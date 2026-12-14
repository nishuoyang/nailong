import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common'
import { Prisma } from '@prisma/client'
import { PrismaService } from '../prisma/prisma.service'
import { cleanText } from '../common/utils/text'

/** 动态正文上限。原版是短句为主，500 足够，也挡住「把整篇文章贴进来」。 */
export const CHANNEL_CONTENT_MAX = 500
/** 一条动态最多几张配图（原版 1~3 张，给到 4 张余量） */
export const CHANNEL_IMAGES_MAX = 4
/** 配图说明上限 */
const CAPTION_MAX = 60
const ARTIST_MAX = 60
const URL_MAX = 500

/** 公开可见的唯一状态 */
const PUBLISHED = 'published'

/**
 * 旧库的 persona.avatarUrl 可能还是空值（频道首版种子没有写头像）。
 * 这些静态头像随前端发布，按代号兜底后无需为了换头像强制重跑种子；
 * 后台以后给 persona 写入 avatarUrl 时，数据库值优先。
 */
const PERSONA_AVATAR_FALLBACKS: Record<string, string> = {
  feed流助手_DoctorMail: '/channel/doctor-mail-mark.svg',
  桃金娘: '/channel/avatars/char_original_myrtle.png',
  缪尔赛思: '/channel/avatars/char_249_mlyss.png',
  暗索: '/channel/avatars/char_original_rope.png',
  烈夏: '/channel/avatars/char_original_liexia.png',
  蜜莓: '/channel/avatars/char_original_honeyberry.png',
  Medic: '/channel/avatars/char_original_medic.png',
  谬因: '/channel/avatars/char_original_muyin.png',
  可露希尔: '/channel/avatars/char_original_closure.png',
  绮良: '/channel/avatars/char_original_qiliang.png',
  阿米娅: '/channel/avatars/char_002_amiya.png',
  能天使: '/channel/avatars/char_103_angel.png',
  凯尔希: '/channel/avatars/char_003_kalts.png',
  斯卡蒂: '/channel/avatars/char_263_skadi.png',
  W: '/channel/avatars/char_113_cqbw.png',
  德克萨斯: '/channel/avatars/char_102_texas.png',
  银灰: '/channel/avatars/char_172_svrash.png',
  史尔特尔: '/channel/avatars/char_350_surtr.png',
  塞壬唱片bot: '/channel/avatars/char_original_siren.png',
}

function resolvePersonaAvatar(codename: string, avatarUrl: string | null): string | null {
  return avatarUrl ?? PERSONA_AVATAR_FALLBACKS[codename] ?? null
}

const POST_INCLUDE = {
  persona: { select: { id: true, codename: true, title: true, avatarUrl: true } },
  author: { select: { id: true, username: true, avatarUrl: true } },
  images: { orderBy: { sortOrder: 'asc' } },
  track: { include: { track: true } },
} as const satisfies Prisma.ChannelPostInclude

type PostWithRelations = Prisma.ChannelPostGetPayload<{ include: typeof POST_INCLUDE }>

export interface ChannelImageInput {
  url?: unknown
  sourceUrl?: unknown
  artist?: unknown
  platform?: unknown
  license?: unknown
  caption?: unknown
}

export interface ListPostsParams {
  size?: number
  /** 游标：上一页最后一条的 `publishedAt|id`，兼容旧的单独 ISO 时间 */
  before?: string
  /** 角色 id 过滤（侧栏点角色） */
  personaId?: string
  /** 关键词（正文 / 角色代号） */
  q?: string
  /** 卡片类型过滤：pic / text / music；缺省或 all 表示全部 */
  type?: string
}

@Injectable()
export class ChannelService {
  constructor(private prisma: PrismaService) {}

  // ─────────────────────────── 序列化 ───────────────────────────

  /**
   * 出站形状。注意 `liked` 不是数据库字段：同一条动态对不同访客不同，
   * 由 listPosts/findOne 单独批量查一次 ChannelLike 得到（不做 N+1）。
   */
  private toPublic(row: PostWithRelations, liked: boolean) {
    return {
      id: row.id,
      content: row.content,
      status: row.status,
      likeCount: row.likeCount,
      liked,
      publishedAt: row.publishedAt,
      createdAt: row.createdAt,
      persona: row.persona
        ? {
            id: row.persona.id,
            codename: row.persona.codename,
            title: row.persona.title,
            avatarUrl: resolvePersonaAvatar(row.persona.codename, row.persona.avatarUrl),
          }
        : null,
      author: {
        id: row.author.id,
        username: row.author.username,
        avatarUrl: row.author.avatarUrl,
      },
      /** 展示名：优先干员代号，其次账号昵称 —— 前端只认这一个字段 */
      displayName: row.persona?.codename ?? row.author.username,
      images: row.images.map((img) => ({
        id: img.id,
        url: img.url,
        sourceUrl: img.sourceUrl,
        artist: img.artist,
        platform: img.platform,
        license: img.license,
        caption: img.caption,
      })),
      track: row.track?.track
        ? {
            id: row.track.track.id,
            title: row.track.track.title,
            artist: row.track.track.artist,
            album: row.track.track.album,
            audioUrl: row.track.track.audioUrl,
            coverUrl: row.track.track.coverUrl,
            duration: row.track.track.duration,
            sourceName: row.track.track.sourceName,
            sourceUrl: row.track.track.sourceUrl,
          }
        : null,
    }
  }

  /** 批量取「我点过赞的动态 id」，避免每条动态一次查询 */
  private async likedIds(postIds: string[], viewerId?: string): Promise<Set<string>> {
    if (!viewerId || postIds.length === 0) return new Set()
    const rows = await this.prisma.channelLike.findMany({
      where: { userId: viewerId, postId: { in: postIds } },
      select: { postId: true },
    })
    return new Set(rows.map((r) => r.postId))
  }

  // ─────────────────────────── 公开读 ───────────────────────────

  async listPosts(params: ListPostsParams, viewerId?: string) {
    const size = Math.min(Math.max(params.size ?? 20, 1), 60)
    const filters: Prisma.ChannelPostWhereInput[] = [{ status: PUBLISHED }]

    if (params.personaId) filters.push({ personaId: params.personaId })

    const term = params.q?.trim()
    if (term) {
      filters.push({
        OR: [{ content: { contains: term } }, { persona: { codename: { contains: term } } }],
      })
    }

    const kind = params.type?.trim().toLowerCase()
    if (kind === 'pic') {
      filters.push({ track: { is: null } }, { images: { some: {} } })
    } else if (kind === 'text') {
      filters.push({ track: { is: null } }, { images: { none: {} } })
    } else if (kind === 'music') {
      filters.push({ track: { isNot: null } })
    } else if (kind && kind !== 'all') {
      throw new BadRequestException('type 只能是 pic / text / music / all')
    }

    const where: Prisma.ChannelPostWhereInput = { AND: filters }
    const pageFilters = [...filters]
    if (params.before) {
      pageFilters.push(this.parsePostCursor(params.before))
    }
    const pageWhere: Prisma.ChannelPostWhereInput = { AND: pageFilters }

    // 多取一条判断 hasMore，避免额外 count（SQLite 上 count 也是全表扫）
    const rows = await this.prisma.channelPost.findMany({
      where: pageWhere,
      include: POST_INCLUDE,
      orderBy: [{ publishedAt: 'desc' }, { id: 'desc' }],
      take: size + 1,
    })
    const hasMore = rows.length > size
    const page = hasMore ? rows.slice(0, size) : rows
    const liked = await this.likedIds(page.map((r) => r.id), viewerId)

    return {
      data: page.map((row) => this.toPublic(row, liked.has(row.id))),
      meta: {
        size,
        hasMore,
        nextBefore: hasMore
          ? this.formatPostCursor(page[page.length - 1].publishedAt, page[page.length - 1].id)
          : null,
        total: await this.prisma.channelPost.count({ where }),
      },
    }
  }

  async findOne(id: string, viewerId?: string, isAdmin = false) {
    const row = await this.prisma.channelPost.findUnique({
      where: { id },
      include: POST_INCLUDE,
    })
    if (!row) throw new NotFoundException('动态不存在')
    if (row.status !== PUBLISHED && !isAdmin) throw new NotFoundException('动态不存在')
    const liked = await this.likedIds([row.id], viewerId)
    return this.toPublic(row, liked.has(row.id))
  }

  async listPersonas() {
    const rows = await this.prisma.channelPersona.findMany({
      where: { isActive: true },
      orderBy: [{ sortOrder: 'asc' }, { codename: 'asc' }],
      select: { id: true, codename: true, title: true, avatarUrl: true, sortOrder: true },
    })
    return rows.map((row) => ({
      ...row,
      avatarUrl: resolvePersonaAvatar(row.codename, row.avatarUrl),
    }))
  }

  async listTracks() {
    const rows = await this.prisma.channelTrack.findMany({
      where: { status: 'approved' },
      orderBy: { createdAt: 'desc' },
      select: {
        id: true,
        title: true,
        artist: true,
        album: true,
        audioUrl: true,
        coverUrl: true,
        duration: true,
        sourceName: true,
        sourceUrl: true,
      },
    })
    return rows
  }

  /**
   * 未读数与已读水位。
   *
   * 游客没有 lastSeenAt，返回「最近 24 小时发布数」当未读——它不会持久化成红点，
   * 只在页面上做「NEW」标记用。登录用户才有真正的水位。
   */
  async getStatus(viewerId?: string) {
    const [total, latest] = await Promise.all([
      this.prisma.channelPost.count({ where: { status: PUBLISHED } }),
      this.prisma.channelPost.findFirst({
        where: { status: PUBLISHED },
        orderBy: { publishedAt: 'desc' },
        select: { publishedAt: true },
      }),
    ])

    let unreadCount = 0
    let lastSeenAt: Date | null = null
    if (viewerId) {
      const user = await this.prisma.user.findUnique({
        where: { id: viewerId },
        select: { lastSeenAt: true },
      })
      lastSeenAt = user?.lastSeenAt ?? null
      const since = lastSeenAt ?? new Date(Date.now() - 24 * 60 * 60 * 1000)
      unreadCount = await this.prisma.channelPost.count({
        where: { status: PUBLISHED, publishedAt: { gt: since } },
      })
    } else {
      unreadCount = await this.prisma.channelPost.count({
        where: {
          status: PUBLISHED,
          publishedAt: { gt: new Date(Date.now() - 24 * 60 * 60 * 1000) },
        },
      })
    }

    return {
      total,
      latestPublishedAt: latest?.publishedAt ?? null,
      lastSeenAt,
      unreadCount,
    }
  }

  /** 进入频道时把水位推到当前时刻 */
  async markSeen(userId: string) {
    const now = new Date()
    await this.prisma.user.update({ where: { id: userId }, data: { lastSeenAt: now } })
    return { lastSeenAt: now, unreadCount: 0 }
  }

  // ─────────────────────────── 点赞 ───────────────────────────

  /**
   * 点赞 toggle。与 images 的点赞保持同一套写法：
   * 事务内 INSERT/DELETE + 维护计数，并处理并发下的唯一键冲突（P2002）。
   */
  async toggleLike(userId: string, postId: string) {
    const post = await this.prisma.channelPost.findUnique({ where: { id: postId } })
    if (!post || post.status !== PUBLISHED) throw new NotFoundException('动态不存在')

    const existing = await this.prisma.channelLike.findUnique({
      where: { postId_userId: { postId, userId } },
    })

    if (existing) {
      const [, updated] = await this.prisma.$transaction([
        this.prisma.channelLike.delete({ where: { id: existing.id } }),
        this.prisma.channelPost.update({
          where: { id: postId },
          data: { likeCount: { decrement: 1 } },
        }),
      ])
      return { liked: false, likeCount: updated.likeCount }
    }

    try {
      const [, updated] = await this.prisma.$transaction([
        this.prisma.channelLike.create({ data: { userId, postId } }),
        this.prisma.channelPost.update({
          where: { id: postId },
          data: { likeCount: { increment: 1 } },
        }),
      ])
      return { liked: true, likeCount: updated.likeCount }
    } catch (err: any) {
      if (err?.code === 'P2002') {
        const fresh = await this.prisma.channelPost.findUnique({ where: { id: postId } })
        return { liked: true, likeCount: fresh?.likeCount ?? post.likeCount }
      }
      throw err
    }
  }

  // ─────────────────────────── 写入（后台用） ───────────────────────────

  /**
   * 归一化配图入参。
   *
   * 只接受 http(s) 绝对地址：`javascript:` / `data:` 这类协议一旦进库，
   * 前端 <img src> 会变成可执行面（data: 图片本身无害，但它会绕过「外链可追溯」这条原则）。
   */
  normalizeImages(raw: unknown): Array<{
    url: string
    sourceUrl: string | null
    artist: string | null
    platform: string | null
    license: string | null
    caption: string | null
  }> {
    if (raw === undefined || raw === null) return []
    let list: unknown[] = []
    if (Array.isArray(raw)) list = raw
    else if (typeof raw === 'string') {
      // 允许后台表单直接贴「一行一个 URL」
      list = raw
        .split(/\r?\n/)
        .map((line) => line.trim())
        .filter(Boolean)
    } else {
      throw new BadRequestException('images 格式不正确')
    }

    if (list.length > CHANNEL_IMAGES_MAX) {
      throw new BadRequestException(`一条动态最多 ${CHANNEL_IMAGES_MAX} 张配图`)
    }

    return list.map((item) => {
      const obj: ChannelImageInput =
        typeof item === 'string' ? { url: item } : ((item ?? {}) as ChannelImageInput)
      const url = String(obj.url ?? '').trim()
      if (!/^https?:\/\//i.test(url) || url.length > URL_MAX) {
        throw new BadRequestException('配图必须是 http(s) 外链')
      }
      const sourceUrl = typeof obj.sourceUrl === 'string' ? obj.sourceUrl.trim() : ''
      return {
        url,
        sourceUrl:
          /^https?:\/\//i.test(sourceUrl) && sourceUrl.length <= URL_MAX ? sourceUrl : null,
        artist: obj.artist ? cleanText(obj.artist, ARTIST_MAX) || null : null,
        platform: obj.platform ? cleanText(obj.platform, 20) || null : null,
        license: obj.license ? cleanText(obj.license, 20) || null : null,
        caption: obj.caption ? cleanText(obj.caption, CAPTION_MAX) || null : null,
      }
    })
  }

  normalizeContent(raw: unknown): string {
    const content = cleanText(raw, CHANNEL_CONTENT_MAX)
    if (!content) throw new BadRequestException('正文不能为空')
    return content
  }

  /**
   * 创建动态。
   *
   * `publish` 的口径刻意收紧：
   *   - 'now'      管理员当场确认发布（人已经看过内容了，这是「审核通过」的一种）
   *   - 'schedule' 定时发布，需要 scheduledAt 在未来
   *   - 省略       存为 pending 草稿，等审核
   * AI 生成走的是最后一种，且在 scheduler 里写死，不给它任何直接发布的口子。
   */
  async createPost(input: {
    authorId: string
    content: unknown
    personaId?: string | null
    images?: unknown
    trackId?: string | null
    scheduledAt?: string | null
    publish?: 'now' | 'schedule' | null
    source?: string
  }) {
    const content = this.normalizeContent(input.content)
    const images = this.normalizeImages(input.images)
    const persona = await this.resolvePersona(input.personaId)
    const scheduledAt = this.parseDate(input.scheduledAt)
    const trackId = await this.resolveTrack(input.trackId)

    let status = 'pending'
    let publishedAt: Date | null = null

    if (input.publish === 'now') {
      status = PUBLISHED
      publishedAt = new Date()
    } else if (input.publish === 'schedule') {
      if (!scheduledAt) throw new BadRequestException('定时发布需要 scheduledAt')
      if (scheduledAt.getTime() <= Date.now()) {
        throw new BadRequestException('scheduledAt 必须晚于当前时间')
      }
      status = 'approved'
    }

    const created = await this.prisma.channelPost.create({
      data: {
        authorId: input.authorId,
        personaId: persona?.id ?? null,
        content,
        status,
        scheduledAt,
        publishedAt,
        source: input.source ?? 'admin',
        images: images.length ? { create: images.map((img, i) => ({ ...img, sortOrder: i })) } : undefined,
        track: trackId ? { create: { trackId } } : undefined,
      },
      include: POST_INCLUDE,
    })

    return this.toAdmin(created)
  }

  /** 后台视角的出站形状：多带 status / scheduledAt / source，方便列表与编辑器 */
  toAdmin(row: PostWithRelations & { status: string; scheduledAt: Date | null; source: string }) {
    const base = this.toPublic(row, false)
    return {
      ...base,
      status: row.status,
      scheduledAt: row.scheduledAt,
      source: row.source,
      authorId: row.authorId,
      personaId: row.personaId ?? null,
    }
  }

  async listAdminPosts(params: { status?: string; page?: number; size?: number; q?: string }) {
    const page = Math.max(params.page ?? 1, 1)
    const size = Math.min(Math.max(params.size ?? 20, 1), 100)
    const where: Prisma.ChannelPostWhereInput = {}
    if (params.status) where.status = params.status
    const term = params.q?.trim()
    if (term) {
      where.OR = [
        { content: { contains: term } },
        { persona: { codename: { contains: term } } },
      ]
    }

    const [rows, total] = await Promise.all([
      this.prisma.channelPost.findMany({
        where,
        include: POST_INCLUDE,
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        skip: (page - 1) * size,
        take: size,
      }),
      this.prisma.channelPost.count({ where }),
    ])

    return {
      data: rows.map((row) => this.toAdmin(row)),
      meta: { page, size, total, totalPages: Math.max(Math.ceil(total / size), 1) },
    }
  }

  /**
   * 审核：approve / reject。
   *
   * 「通过」有两种落法：
   *   - 给了未来的 scheduledAt → status='approved'，由定时任务到点翻成 published
   *   - 否则立刻 → status='published' + publishedAt=now
   * 这里**没有**「approve 之后仍不公开」的中间态，避免出现「审核通过了但用户看不到」的悬空数据。
   */
  async reviewPost(id: string, action: string, scheduledAtRaw?: string | null) {
    const post = await this.prisma.channelPost.findUnique({ where: { id } })
    if (!post) throw new NotFoundException('动态不存在')

    if (action === 'reject') {
      if (post.status === PUBLISHED) {
        throw new BadRequestException('已发布的动态请用下架，而不是拒绝')
      }
      const updated = await this.prisma.channelPost.update({
        where: { id },
        data: { status: 'rejected' },
        include: POST_INCLUDE,
      })
      return this.toAdmin(updated)
    }

    if (action !== 'approve') throw new BadRequestException('action 只能是 approve / reject')

    const scheduledAt = this.parseDate(scheduledAtRaw)
    const future = scheduledAt && scheduledAt.getTime() > Date.now()
    const updated = await this.prisma.channelPost.update({
      where: { id },
      data: future
        ? { status: 'approved', scheduledAt }
        : { status: PUBLISHED, publishedAt: new Date(), scheduledAt: scheduledAt ?? null },
      include: POST_INCLUDE,
    })
    return this.toAdmin(updated)
  }

  async updatePost(
    id: string,
    patch: {
      content?: unknown
      personaId?: string | null
      images?: unknown
      trackId?: string | null
      scheduledAt?: string | null
      status?: string
    },
  ) {
    const post = await this.prisma.channelPost.findUnique({ where: { id } })
    if (!post) throw new NotFoundException('动态不存在')

    const data: Prisma.ChannelPostUpdateInput = {}
    if (patch.content !== undefined) data.content = this.normalizeContent(patch.content)
    if (patch.personaId !== undefined) {
      const persona = await this.resolvePersona(patch.personaId)
      data.persona = persona ? { connect: { id: persona.id } } : { disconnect: true }
    }
    if (patch.scheduledAt !== undefined) data.scheduledAt = this.parseDate(patch.scheduledAt)
    if (patch.status !== undefined) {
      if (!['pending', 'approved', PUBLISHED, 'rejected', 'offline'].includes(patch.status)) {
        throw new BadRequestException('status 不合法')
      }
      data.status = patch.status
      if (patch.status === PUBLISHED && !post.publishedAt) data.publishedAt = new Date()
    }

    if (patch.trackId !== undefined) {
      const trackId = await this.resolveTrack(patch.trackId)
      await this.prisma.channelPostTrack.deleteMany({ where: { postId: id } })
      if (trackId) await this.prisma.channelPostTrack.create({ data: { postId: id, trackId } })
    }

    if (patch.images !== undefined) {
      const images = this.normalizeImages(patch.images)
      await this.prisma.channelPostImage.deleteMany({ where: { postId: id } })
      if (images.length) {
        await this.prisma.channelPostImage.createMany({
          data: images.map((img, i) => ({ ...img, postId: id, sortOrder: i })),
        })
      }
    }

    const updated = await this.prisma.channelPost.update({
      where: { id },
      data,
      include: POST_INCLUDE,
    })
    return this.toAdmin(updated)
  }

  async deletePost(id: string) {
    const post = await this.prisma.channelPost.findUnique({ where: { id } })
    if (!post) throw new NotFoundException('动态不存在')
    // 配图 / 点赞 / 曲目关联都是 onDelete: Cascade，删一行即可
    await this.prisma.channelPost.delete({ where: { id } })
    return { id, deleted: true }
  }

  /** 版权致谢页的数据源：曲目 + 配图（带出处），只出公开内容 */
  async credits() {
    const [tracks, images] = await Promise.all([
      this.prisma.channelTrack.findMany({
        where: { status: 'approved' },
        orderBy: { createdAt: 'asc' },
        select: {
          id: true,
          title: true,
          artist: true,
          album: true,
          sourceName: true,
          sourceUrl: true,
        },
      }),
      this.prisma.channelPostImage.findMany({
        where: { post: { status: PUBLISHED } },
        orderBy: { id: 'asc' },
        select: {
          id: true,
          url: true,
          sourceUrl: true,
          artist: true,
          platform: true,
          license: true,
          caption: true,
          post: { select: { id: true, persona: { select: { codename: true } } } },
        },
      }),
    ])

    return {
      tracks,
      images: images.map((img) => ({
        id: img.id,
        url: img.url,
        sourceUrl: img.sourceUrl,
        artist: img.artist,
        platform: img.platform,
        license: img.license,
        caption: img.caption,
        postId: img.post.id,
        persona: img.post.persona?.codename ?? null,
      })),
    }
  }

  // ─────────────────────────── 内部工具 ───────────────────────────

  private async resolvePersona(raw?: string | null) {
    if (!raw) return null
    const persona = await this.prisma.channelPersona.findUnique({ where: { id: String(raw) } })
    if (!persona) throw new BadRequestException('角色不存在')
    if (!persona.isActive) throw new BadRequestException('该角色已停用')
    return persona
  }

  private async resolveTrack(raw?: string | null) {
    if (!raw) return null
    const track = await this.prisma.channelTrack.findUnique({ where: { id: String(raw) } })
    if (!track) throw new BadRequestException('曲目不存在')
    if (track.status !== 'approved') throw new BadRequestException('曲目尚未通过审核')
    return track.id
  }

  private parseDate(raw?: string | null): Date | null {
    if (!raw) return null
    const date = new Date(raw)
    if (Number.isNaN(date.getTime())) throw new BadRequestException('时间格式不正确')
    return date
  }

  /**
   * 动态游标使用 `publishedAt|id`。
   *
   * 只按时间翻页时，同一毫秒发布的动态会在 `published_at < before` 下被跳过；
   * 把 id 作为第二排序键一起编码即可稳定续页。旧客户端传纯 ISO 时间仍然兼容。
   */
  private parsePostCursor(raw: string): Prisma.ChannelPostWhereInput {
    const [rawDate, id] = raw.split('|')
    const date = new Date(rawDate)
    if (Number.isNaN(date.getTime())) throw new BadRequestException('before 不是合法游标')
    if (!id) return { publishedAt: { lt: date } }
    return {
      OR: [
        { publishedAt: { lt: date } },
        { publishedAt: date, id: { lt: id } },
      ],
    }
  }

  private formatPostCursor(date: Date | null, id: string): string | null {
    return date ? `${date.toISOString()}|${id}` : null
  }
}
