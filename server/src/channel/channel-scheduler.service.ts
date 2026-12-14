import { Injectable, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common'
import { PrismaService } from '../prisma/prisma.service'
import { RedisService } from '../redis/redis.service'
import { cleanText } from '../common/utils/text'
import { CHANNEL_CONTENT_MAX } from './channel.service'

/**
 * 罗德岛动态频道的「云端定时任务」。
 *
 * ── 为什么不用 @nestjs/schedule ──
 * 生产机上只跑两个 setInterval，加一个依赖意味着多一份安装体积与升级面；
 * 而 setInterval 在这里的语义完全够用（进程常驻、容器 restart: unless-stopped）。
 * 代价是「重入」要自己防：靠 Redis 的 SET NX EX 做互斥，多副本同时部署也只跑一次。
 *
 * ── 为什么不用本地电脑上的定时任务 ──
 * 那是绑定「某个会话 / 某台机器」的：机器一关就停，而且 AI 会话本身非确定性。
 * 发布动作必须在服务器上、可重放、可观测。
 *
 * ── 两个定时器 ──
 *   1) 生成：每 N 分钟（Setting 可改，默认 240）挑 1~2 个角色，调 LLM 生成草稿写 pending
 *   2) 发布：每分钟扫 approved 且 scheduledAt 到点的动态，翻成 published
 *
 * ── 硬闸 ──
 * AI 生成的动态**只写 pending**，代码里没有任何一条路径能让它直接变 published。
 * 人工审核是唯一出口。这是为了让「AI 说错话」的代价停在后台，而不是停在公开时间线上。
 */
const SETTING_INTERVAL = 'channel_gen_interval_minutes'
const SETTING_ENABLED = 'channel_gen_enabled'
const SETTING_BATCH = 'channel_gen_batch'
const SETTING_LAST_AT = 'channel_gen_last_at'
const SETTING_LAST_RESULT = 'channel_gen_last_result'

const DEFAULT_INTERVAL_MINUTES = 240
const DEFAULT_BATCH = 2
const MIN_INTERVAL_MINUTES = 1
const MAX_INTERVAL_MINUTES = 24 * 60

/** 互斥锁：比单次生成的最长耗时（LLM 60s 超时 × 批次数）留足余量 */
const GEN_LOCK_KEY = 'lock:channel:gen'
const GEN_LOCK_TTL = 600
const PUBLISH_LOCK_KEY = 'lock:channel:publish'
const PUBLISH_LOCK_TTL = 55

/** 每分钟轮询一次；真正「该不该跑」由 Setting 里的间隔决定 */
const TICK_MS = 60_000

interface GeneratedItem {
  persona: string
  content: string
}

@Injectable()
export class ChannelSchedulerService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(ChannelSchedulerService.name)
  private generationTimer?: NodeJS.Timeout
  private publishTimer?: NodeJS.Timeout
  /** 进程内状态：仅用于后台展示「正在生成」 */
  private generating = false
  /** 发布扫描的最近一次执行时间与结果 —— 后台能看到「扫描确实在跑」，而不是只看代码猜 */
  private lastTickAt: Date | null = null
  private lastPublishResult: string | null = null
  /** 「没配 key」的提示节流（见 runGeneration 里的注释） */
  private lastNoKeyLogAt = 0

  constructor(
    private prisma: PrismaService,
    private redis: RedisService,
  ) {}

  onModuleInit() {
    const interval = Number(process.env.CHANNEL_TICK_MS) || TICK_MS
    this.generationTimer = setInterval(() => void this.tickGeneration(), interval)
    this.publishTimer = setInterval(() => void this.tickPublish(), interval)
    // 启动后先跑一次发布扫描（补上停机期间到点的动态），生成则留 20s 余量，
    // 避免和「首次启动还要建桶/连库」抢资源。
    setTimeout(() => void this.tickPublish(), 8_000).unref?.()
    setTimeout(() => void this.tickGeneration(), 20_000).unref?.()

    this.logger.log(
      `频道定时器已启动：生成按 Setting（默认 ${DEFAULT_INTERVAL_MINUTES} 分钟）轮询，` +
        `发布扫描每 ${Math.round(interval / 1000)}s 一次；LLM ${this.llmConfigured ? '已配置' : '未配置（生成将跳过）'}`,
    )
  }

  onModuleDestroy() {
    if (this.generationTimer) clearInterval(this.generationTimer)
    if (this.publishTimer) clearInterval(this.publishTimer)
  }

  // ───────────────────────── 配置读写 ─────────────────────────

  private get llmConfigured(): boolean {
    return !!process.env.CHANNEL_LLM_API_KEY
  }

  private async readSetting(key: string): Promise<string | null> {
    const row = await this.prisma.setting.findUnique({ where: { key } })
    return row?.value ?? null
  }

  private async writeSetting(key: string, value: string): Promise<void> {
    await this.prisma.setting.upsert({
      where: { key },
      create: { key, value },
      update: { value },
    })
  }

  private async intervalMinutes(): Promise<number> {
    const raw = Number(await this.readSetting(SETTING_INTERVAL))
    if (!Number.isFinite(raw) || raw <= 0) return DEFAULT_INTERVAL_MINUTES
    return Math.min(Math.max(Math.round(raw), MIN_INTERVAL_MINUTES), MAX_INTERVAL_MINUTES)
  }

  private async enabled(): Promise<boolean> {
    const raw = await this.readSetting(SETTING_ENABLED)
    // 没配过就是开着的：默认值是「每 4 小时一条」，与原版「数小时一更」一致
    return raw === null ? true : raw !== 'false'
  }

  private async batchSize(): Promise<number> {
    const raw = Number(await this.readSetting(SETTING_BATCH))
    if (!Number.isFinite(raw) || raw <= 0) return DEFAULT_BATCH
    return Math.min(Math.max(Math.round(raw), 1), 3)
  }

  async getState() {
    const [interval, enabled, batch, lastAt, lastResult] = await Promise.all([
      this.intervalMinutes(),
      this.enabled(),
      this.batchSize(),
      this.readSetting(SETTING_LAST_AT),
      this.readSetting(SETTING_LAST_RESULT),
    ])

    const last = lastAt ? new Date(lastAt) : null
    const next = last && enabled ? new Date(last.getTime() + interval * 60_000) : null

    const [pending, approved, published] = await Promise.all([
      this.prisma.channelPost.count({ where: { status: 'pending' } }),
      this.prisma.channelPost.count({ where: { status: 'approved' } }),
      this.prisma.channelPost.count({ where: { status: 'published' } }),
    ])

    return {
      enabled,
      intervalMinutes: interval,
      batch,
      llmConfigured: this.llmConfigured,
      lastRunAt: last,
      nextRunAt: next,
      lastResult,
      generating: this.generating,
      lastPublishTickAt: this.lastTickAt,
      lastPublishResult: this.lastPublishResult,
      counts: { pending, approved, published },
      tickMs: Number(process.env.CHANNEL_TICK_MS) || TICK_MS,
    }
  }

  async updateSettings(patch: { enabled?: boolean; intervalMinutes?: number }) {
    if (patch.enabled !== undefined) {
      await this.writeSetting(SETTING_ENABLED, patch.enabled ? 'true' : 'false')
    }
    if (patch.intervalMinutes !== undefined) {
      const value = Math.round(Number(patch.intervalMinutes))
      if (!Number.isFinite(value) || value < MIN_INTERVAL_MINUTES || value > MAX_INTERVAL_MINUTES) {
        throw new Error(`生成间隔必须在 ${MIN_INTERVAL_MINUTES}~${MAX_INTERVAL_MINUTES} 分钟之间`)
      }
      await this.writeSetting(SETTING_INTERVAL, String(value))
    }
    return this.getState()
  }

  // ───────────────────────── 定时器 1：到点发布 ─────────────────────────

  /**
   * 把「已审核 + 到点」的动态翻成 published。
   *
   * 为什么发布要单独一个定时器而不是在审核时算好：
   * 定时发布的价值就在「到点时服务端还活着就一定会发」——审核那一刻写入的是意图，
   * 真正生效要靠这个轮询。它也让「服务器重启」这件事变得无害：重启后第一轮扫描会补发。
   */
  async tickPublish(): Promise<{ published: number; skipped?: string }> {
    this.lastTickAt = new Date()
    const got = await this.redis.setNx(PUBLISH_LOCK_KEY, String(process.pid), PUBLISH_LOCK_TTL)
    if (!got) {
      this.lastPublishResult = 'locked'
      return { published: 0, skipped: 'locked' }
    }

    try {
      const now = new Date()
      const due = await this.prisma.channelPost.findMany({
        where: { status: 'approved', scheduledAt: { lte: now } },
        select: { id: true, personaId: true },
        take: 50,
      })
      if (due.length === 0) {
        this.lastPublishResult = `无到点动态（${now.toISOString().slice(11, 19)}）`
        return { published: 0 }
      }

      const ids = due.map((row) => row.id)
      await this.prisma.channelPost.updateMany({
        where: { id: { in: ids } },
        data: { status: 'published', publishedAt: now },
      })
      this.logger.log(`频道定时发布：${ids.length} 条到点动态已发布`)
      this.lastPublishResult = `已发布 ${ids.length} 条（${now.toISOString().slice(11, 19)}）`
      return { published: ids.length }
    } catch (err) {
      this.logger.error(`频道定时发布失败：${(err as Error)?.message ?? err}`)
      this.lastPublishResult = `失败：${(err as Error)?.message ?? err}`
      return { published: 0, skipped: 'error' }
    } finally {
      await this.redis.del(PUBLISH_LOCK_KEY)
    }
  }

  // ───────────────────────── 定时器 2：生成草稿 ─────────────────────────

  private async tickGeneration(): Promise<void> {
    try {
      if (this.generating) return
      if (!(await this.enabled())) return

      const interval = await this.intervalMinutes()
      const lastAtRaw = await this.readSetting(SETTING_LAST_AT)
      const lastAt = lastAtRaw ? new Date(lastAtRaw).getTime() : 0
      // 从没跑过（lastAt=0）也要等一个完整间隔再跑第一次吗？
      // 不要：新部署的站点应当尽快有内容。启动 20s 后的第一跳就生成一轮。
      if (lastAt && Date.now() - lastAt < interval * 60_000 - 5_000) return

      await this.runGeneration('timer')
    } catch (err) {
      this.logger.error(`频道生成轮询异常：${(err as Error)?.message ?? err}`)
    }
  }

  /**
   * 跑一轮生成。`trigger` 只用于日志区分 timer / manual。
   *
   * 返回结构化结果而不是抛出：后台点「立即生成」时，前端要能显示「没配 key / 被锁 / 生成了几条」，
   * 而不是一个 500。
   */
  async runGeneration(trigger: 'timer' | 'manual') {
    if (this.generating) return { ok: false, reason: 'already-running' as const, created: 0 }
    if (!this.llmConfigured) {
      // 不写 lastRunAt：没配 key 不算跑过，否则配好 key 之后要白等一个间隔
      //
      // 但这行日志不能每 60s 打一次（轮询间隔就是 1 分钟），否则日志会被刷满、
      // 真正的错误反而被埋掉。一小时说一次足够提醒运维去配 key。
      if (Date.now() - this.lastNoKeyLogAt > 3600_000) {
        this.lastNoKeyLogAt = Date.now()
        this.logger.warn(`频道生成跳过（${trigger}）：未配置 CHANNEL_LLM_API_KEY（每小时只提示一次）`)
      }
      return { ok: false, reason: 'no-llm-key' as const, created: 0 }
    }

    const got = await this.redis.setNx(GEN_LOCK_KEY, String(process.pid), GEN_LOCK_TTL)
    if (!got) {
      this.logger.log(`频道生成跳过（${trigger}）：另一实例正持锁`)
      return { ok: false, reason: 'locked' as const, created: 0 }
    }

    this.generating = true
    const startedAt = Date.now()
    try {
      const batch = await this.batchSize()
      // 塞壬唱片bot 只发音乐卡，feed助手只转发频道内容，都不参与文字生成
      const candidates = await this.prisma.channelPersona.findMany({
        where: {
          isActive: true,
          NOT: { codename: { in: ['塞壬唱片bot', 'feed流助手_DoctorMail'] } },
        },
        orderBy: { sortOrder: 'asc' },
      })
      if (candidates.length === 0) {
        this.logger.warn('频道生成跳过：没有启用的角色')
        return { ok: false, reason: 'no-persona' as const, created: 0 }
      }

      const picked = shuffle(candidates).slice(0, batch)
      const items = await this.callLlm(picked)
      const created: Array<{ id: string; persona: string }> = []

      for (const item of items) {
        const persona = picked.find((p) => p.codename === item.persona)
        if (!persona) continue
        const content = cleanText(item.content, CHANNEL_CONTENT_MAX)
        if (content.length < 8) continue

        // 完全重复的正文不再入库（LLM 偶尔会把上一条原样吐回来）
        const dup = await this.prisma.channelPost.findFirst({
          where: { content },
          select: { id: true },
        })
        if (dup) continue

        const official = await this.prisma.user.findFirst({
          where: { role: 'official' },
          select: { id: true },
        })
        if (!official) {
          this.logger.error('频道生成失败：官方账号不存在（请先跑 prisma/seed-channel.ts）')
          break
        }

        const row = await this.prisma.channelPost.create({
          data: {
            authorId: official.id,
            personaId: persona.id,
            content,
            // 硬编码 pending：AI 永远不能自己发布
            status: 'pending',
            source: 'ai',
          },
          select: { id: true },
        })
        created.push({ id: row.id, persona: persona.codename })
      }

      const seconds = ((Date.now() - startedAt) / 1000).toFixed(1)
      const summary =
        created.length > 0
          ? `生成 ${created.length} 条草稿（${created.map((c) => c.persona).join('、')}），耗时 ${seconds}s`
          : `本轮未产出草稿，耗时 ${seconds}s`
      await this.writeSetting(SETTING_LAST_AT, new Date().toISOString())
      await this.writeSetting(SETTING_LAST_RESULT, `[${trigger}] ${summary}`)
      this.logger.log(`频道生成完成（${trigger}）：${summary}`)

      return { ok: true, created: created.length, items: created, summary }
    } catch (err) {
      const message = (err as Error)?.message ?? String(err)
      // 失败也记 lastRunAt：否则每 60s 重试一次失败，日志会被刷满
      await this.writeSetting(SETTING_LAST_AT, new Date().toISOString())
      await this.writeSetting(SETTING_LAST_RESULT, `[${trigger}] 失败：${message}`)
      this.logger.error(`频道生成失败（${trigger}）：${message}`)
      return { ok: false, reason: 'error' as const, created: 0, message }
    } finally {
      this.generating = false
      await this.redis.del(GEN_LOCK_KEY)
    }
  }

  // ───────────────────────── LLM ─────────────────────────

  /**
   * 调 OpenAI 兼容的 chat/completions。
   *
   * 用 Node 内置 fetch（Node 18+ 自带），不装 SDK：
   * 这里只需要「发一段 prompt、收一段文本」，SDK 带来的是依赖体积与版本漂移。
   *
   * key 只从 process.env 读，且**绝不**出现在任何日志里 —— 出错时只打印状态码与截断后的响应体。
   */
  private async callLlm(
    personas: Array<{ codename: string; title: string | null; promptSeed: string }>,
  ): Promise<GeneratedItem[]> {
    const apiKey = process.env.CHANNEL_LLM_API_KEY as string
    const baseUrl = (process.env.CHANNEL_LLM_BASE_URL || 'https://api.deepseek.com/v1').replace(/\/+$/, '')
    const model = process.env.CHANNEL_LLM_MODEL || 'deepseek-chat'

    const personaBlocks = personas
      .map(
        (p) =>
          `【${p.codename}】（${p.title ?? '罗德岛干员'}）\n${p.promptSeed}`,
      )
      .join('\n\n')

    const system =
      '你在为「罗德岛动态频道」写干员的生活动态。这是一个只有点赞、没有评论的安静频道，' +
      '内容像朋友圈短动态：日常、克制、有余味。\n' +
      '硬性要求：\n' +
      '1. 每条 20~90 个汉字，最多两段；不要标题、不要话题标签、不要表情堆叠（最多 1 个）。\n' +
      '2. 严格遵守角色人设，不要 OOC；不要写战斗、政治、剧情真相与任何剧透。\n' +
      '3. 不要提到「AI」「模型」「生成」或任何元信息；不要重复其他角色的口吻。\n' +
      '4. 只输出 JSON 数组，不要代码块、不要解释。格式：[{"persona":"角色代号","content":"正文"}]'

    const user = `${personaBlocks}\n\n请为上面每个角色各写 1 条动态，返回 ${personas.length} 条 JSON。`

    const controller = new AbortController()
    const timeout = setTimeout(() => controller.abort(), 60_000)
    let response: Response
    try {
      response = await fetch(`${baseUrl}/chat/completions`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${apiKey}`,
        },
        body: JSON.stringify({
          model,
          messages: [
            { role: 'system', content: system },
            { role: 'user', content: user },
          ],
          temperature: 1.0,
          max_tokens: 600,
        }),
        signal: controller.signal,
      })
    } finally {
      clearTimeout(timeout)
    }

    if (!response.ok) {
      const body = await response.text().catch(() => '')
      throw new Error(`LLM HTTP ${response.status}：${body.slice(0, 200)}`)
    }

    const json = (await response.json()) as {
      choices?: Array<{ message?: { content?: string } }>
    }
    const text = json.choices?.[0]?.message?.content ?? ''
    return parseItems(text, personas.map((p) => p.codename))
  }
}

/**
 * 解析模型返回的 JSON 数组。
 *
 * 现实里模型经常包一层 ```json 代码块，或者在数组前后加一句客套话，
 * 所以这里先剥代码块，再取第一个 `[` 到最后一个 `]` 的片段。
 * 解析失败返回空数组——宁可这一轮不产出，也不要把半截文本当正文入库。
 */
export function parseItems(text: string, allowed: string[]): GeneratedItem[] {
  if (!text) return []
  let body = text.trim()
  const fence = /```(?:json)?\s*([\s\S]*?)```/i.exec(body)
  if (fence) body = fence[1].trim()
  const start = body.indexOf('[')
  const end = body.lastIndexOf(']')
  if (start < 0 || end <= start) return []
  try {
    const parsed = JSON.parse(body.slice(start, end + 1))
    if (!Array.isArray(parsed)) return []
    return parsed
      .map((item) => ({
        persona: String(item?.persona ?? '').trim(),
        content: String(item?.content ?? '').trim(),
      }))
      .filter((item) => allowed.includes(item.persona) && item.content.length > 0)
  } catch {
    return []
  }
}

function shuffle<T>(list: T[]): T[] {
  const copy = [...list]
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1))
    ;[copy[i], copy[j]] = [copy[j], copy[i]]
  }
  return copy
}
