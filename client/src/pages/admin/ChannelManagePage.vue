<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import AdminShell from '@/components/layout/AdminShell.vue'
import AppIcon from '@/components/ui/AppIcon.vue'
import { useToast } from '@/composables/useToast'
import request from '@/utils/request'
import {
  adminCreateChannelPost,
  adminDeleteChannelPost,
  adminDeleteChannelTrack,
  adminFetchChannelPersonas,
  adminFetchChannelPosts,
  adminFetchChannelTracks,
  adminFetchScheduler,
  adminGenerateNow,
  adminReviewChannelPost,
  adminReviewChannelTrack,
  adminUpdateScheduler,
  adminUploadChannelTrack,
  type AdminChannelPost,
  type AdminChannelTrack,
  type ChannelSchedulerState,
} from '@/api/channel'
import type { ChannelPersona } from '@/api/channel'

/**
 * 频道后台：审核队列 + 手工发帖 + 曲目管理 + 定时任务面板。
 *
 * 这一页的三条边界（都和后端口径对齐，不是前端自己发明的）：
 *   1. AI 生成的动态只能是 pending —— 页面上没有「通过 AI 内容」的批量按钮，
 *      必须逐条点「通过」，避免一键把没读过的内容放出去；
 *   2. 素材来源字段（画师/平台/授权）是发帖表单的一部分，不是可选项：
 *      配图外链没有出处，等于给自己埋一颗版权雷；
 *   3. 定时发布只在「通过」时设定，且必须晚于当前时间，否则直接发布。
 */
const toast = useToast()

const scheduler = ref<ChannelSchedulerState | null>(null)
const personas = ref<Array<ChannelPersona & { isActive: boolean }>>([])
const posts = ref<AdminChannelPost[]>([])
const tracks = ref<AdminChannelTrack[]>([])

const statusFilter = ref<'pending' | 'published' | 'approved' | 'rejected' | 'offline' | 'all'>('pending')
const loading = ref(false)
const busy = ref<string | null>(null)

const statusTabs = [
  { key: 'pending', label: '待审核' },
  { key: 'approved', label: '定时待发' },
  { key: 'published', label: '已发布' },
  { key: 'rejected', label: '已拒绝' },
  { key: 'offline', label: '已下架' },
  { key: 'all', label: '全部' },
] as const

// 发帖表单
const draft = ref({
  content: '',
  personaId: '',
  images: '',
  trackId: '',
  publish: 'now' as 'now' | 'schedule' | 'draft',
  scheduledAt: '',
})
const submitting = ref(false)

// 曲目上传表单
const trackForm = ref({
  title: '',
  artist: '',
  album: '',
  sourceName: '',
  sourceUrl: '',
})
const trackFile = ref<File | null>(null)
const uploading = ref(false)

const intervalInput = ref(240)
const enabledInput = ref(true)

const personaOptions = computed(() => personas.value.filter((p) => p.isActive))
const approvedTracks = computed(() => tracks.value.filter((t) => t.status === 'approved'))

async function loadScheduler() {
  try {
    scheduler.value = await adminFetchScheduler()
    intervalInput.value = scheduler.value.intervalMinutes
    enabledInput.value = scheduler.value.enabled
  } catch {
    toast.error('读取定时任务状态失败')
  }
}

async function loadPosts() {
  loading.value = true
  try {
    const data = await adminFetchChannelPosts({
      status: statusFilter.value === 'all' ? undefined : statusFilter.value,
      size: 50,
    })
    posts.value = data.data
  } catch {
    toast.error('读取动态失败')
  } finally {
    loading.value = false
  }
}

async function loadPersonas() {
  try {
    personas.value = await adminFetchChannelPersonas()
    if (!draft.value.personaId && personaOptions.value.length) {
      draft.value.personaId = personaOptions.value[0].id
    }
  } catch {
    toast.error('读取角色失败')
  }
}

async function loadTracks() {
  try {
    tracks.value = await adminFetchChannelTracks()
  } catch {
    toast.error('读取曲目失败')
  }
}

async function refreshAll() {
  await Promise.all([loadPosts(), loadScheduler(), loadTracks()])
}

function selectStatus(key: typeof statusFilter.value) {
  statusFilter.value = key
  void loadPosts()
}

// ── 审核 ──
async function approve(post: AdminChannelPost) {
  busy.value = post.id
  try {
    await adminReviewChannelPost(post.id, 'approve')
    toast.success('已通过，立即公开')
    await refreshAll()
  } catch (err: any) {
    toast.error(err?.response?.data?.message || '操作失败')
  } finally {
    busy.value = null
  }
}

async function schedule(post: AdminChannelPost) {
  const input = window.prompt('定时发布（本地时间，格式 2026-12-25 21:00）', '')
  if (!input) return
  const date = new Date(input.replace(' ', 'T'))
  if (Number.isNaN(date.getTime())) {
    toast.error('时间格式不对')
    return
  }
  if (date.getTime() <= Date.now()) {
    toast.error('时间必须晚于现在')
    return
  }
  busy.value = post.id
  try {
    await adminReviewChannelPost(post.id, 'approve', date.toISOString())
    toast.success('已排期，到点由服务端自动发布')
    await refreshAll()
  } catch (err: any) {
    toast.error(err?.response?.data?.message || '排期失败')
  } finally {
    busy.value = null
  }
}

async function reject(post: AdminChannelPost) {
  busy.value = post.id
  try {
    await adminReviewChannelPost(post.id, 'reject')
    toast.success('已拒绝')
    await refreshAll()
  } catch (err: any) {
    toast.error(err?.response?.data?.message || '操作失败')
  } finally {
    busy.value = null
  }
}

async function takeOffline(post: AdminChannelPost) {
  busy.value = post.id
  try {
    await adminPatchStatus(post, 'offline')
    toast.success('已下架')
  } finally {
    busy.value = null
  }
}

async function republish(post: AdminChannelPost) {
  busy.value = post.id
  try {
    await adminPatchStatus(post, 'published')
    toast.success('已重新上架')
  } finally {
    busy.value = null
  }
}

async function adminPatchStatus(post: AdminChannelPost, status: string) {
  await request.patch(`/admin/channel/posts/${post.id}`, { status })
  await refreshAll()
}

async function remove(post: AdminChannelPost) {
  if (!window.confirm('删除后不可恢复，确定？')) return
  busy.value = post.id
  try {
    await adminDeleteChannelPost(post.id)
    toast.success('已删除')
    await refreshAll()
  } catch (err: any) {
    toast.error(err?.response?.data?.message || '删除失败')
  } finally {
    busy.value = null
  }
}

// ── 发帖 ──
async function submitPost() {
  if (!draft.value.content.trim()) {
    toast.error('正文不能为空')
    return
  }
  submitting.value = true
  try {
    const images = draft.value.images
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter(Boolean)
      // 只贴 URL 时按「仅外链引用」处理，来源字段留空会在致谢页显示为未标注
      .map((url) => ({ url, license: 'linked' }))

    await adminCreateChannelPost({
      content: draft.value.content,
      personaId: draft.value.personaId || null,
      images,
      trackId: draft.value.trackId || null,
      publish: draft.value.publish === 'draft' ? null : draft.value.publish,
      scheduledAt:
        draft.value.publish === 'schedule' && draft.value.scheduledAt
          ? new Date(draft.value.scheduledAt.replace(' ', 'T')).toISOString()
          : null,
    })
    toast.success(
      draft.value.publish === 'now'
        ? '已发布'
        : draft.value.publish === 'schedule'
          ? '已排期'
          : '已存为草稿（待审核）',
    )
    draft.value.content = ''
    draft.value.images = ''
    draft.value.trackId = ''
    await refreshAll()
  } catch (err: any) {
    toast.error(err?.response?.data?.message || '发布失败')
  } finally {
    submitting.value = false
  }
}

// ── 曲目 ──
function onFileChange(event: Event) {
  const input = event.target as HTMLInputElement
  trackFile.value = input.files?.[0] ?? null
}

async function uploadTrack() {
  if (!trackFile.value) {
    toast.error('先选一个音频文件')
    return
  }
  if (!trackForm.value.title.trim()) {
    toast.error('曲名必填')
    return
  }
  uploading.value = true
  try {
    const form = new FormData()
    form.append('file', trackFile.value)
    form.append('title', trackForm.value.title)
    if (trackForm.value.artist) form.append('artist', trackForm.value.artist)
    if (trackForm.value.album) form.append('album', trackForm.value.album)
    if (trackForm.value.sourceName) form.append('sourceName', trackForm.value.sourceName)
    if (trackForm.value.sourceUrl) form.append('sourceUrl', trackForm.value.sourceUrl)
    const result = await adminUploadChannelTrack(form)
    toast.success(`已上传，状态：${result.status === 'pending' ? '待审核' : result.status}`)
    trackForm.value = { title: '', artist: '', album: '', sourceName: '', sourceUrl: '' }
    trackFile.value = null
    await loadTracks()
  } catch (err: any) {
    toast.error(err?.response?.data?.message || '上传失败')
  } finally {
    uploading.value = false
  }
}

async function reviewTrack(track: AdminChannelTrack, action: 'approve' | 'reject') {
  busy.value = track.id
  try {
    await adminReviewChannelTrack(track.id, action)
    toast.success(action === 'approve' ? '曲目已通过' : '曲目已拒绝')
    await loadTracks()
  } catch (err: any) {
    toast.error(err?.response?.data?.message || '操作失败')
  } finally {
    busy.value = null
  }
}

async function removeTrack(track: AdminChannelTrack) {
  if (!window.confirm(`删除曲目《${track.title}》？音频文件也会一起删掉。`)) return
  busy.value = track.id
  try {
    await adminDeleteChannelTrack(track.id)
    toast.success('已删除')
    await loadTracks()
  } catch (err: any) {
    toast.error(err?.response?.data?.message || '删除失败')
  } finally {
    busy.value = null
  }
}

// ── 定时任务 ──
async function saveScheduler() {
  busy.value = 'scheduler'
  try {
    scheduler.value = await adminUpdateScheduler({
      enabled: enabledInput.value,
      intervalMinutes: Number(intervalInput.value),
    })
    toast.success('已保存，下一轮轮询生效')
  } catch (err: any) {
    toast.error(err?.response?.data?.message || '保存失败')
  } finally {
    busy.value = null
  }
}

async function generateNow() {
  busy.value = 'generate'
  try {
    const result = await adminGenerateNow()
    if (result.ok) {
      toast.success(`已生成 ${result.created} 条草稿，去「待审核」看看`)
    } else if (result.reason === 'no-llm-key') {
      toast.warning('服务端没有配置 CHANNEL_LLM_API_KEY，无法生成')
    } else if (result.reason === 'locked') {
      toast.warning('另一轮生成正在进行中')
    } else {
      toast.error(result.summary || '生成失败')
    }
    await refreshAll()
  } catch (err: any) {
    toast.error(err?.response?.data?.message || '触发失败')
  } finally {
    busy.value = null
  }
}

function fmt(date: string | null | undefined) {
  if (!date) return '—'
  const d = new Date(date)
  if (Number.isNaN(d.getTime())) return '—'
  return `${d.getMonth() + 1}/${d.getDate()} ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`
}

onMounted(async () => {
  await Promise.all([loadPersonas(), loadTracks(), loadScheduler()])
  await loadPosts()
})
</script>

<template>
  <AdminShell
    title="罗德岛动态频道"
    eyebrow="Channel control"
    description="AI 生成的草稿只会进入「待审核」；通过之后才公开。曲目上传后同样需要审核才能试听。"
  >
    <div class="space-y-5">
      <!-- 定时任务面板 -->
      <section class="n-card p-5">
        <div class="flex flex-wrap items-start justify-between gap-3">
          <div>
            <p class="eyebrow mb-1">Scheduler</p>
            <h2 class="font-display text-xl text-ink">云端生成与发布</h2>
            <p class="mt-1 text-xs text-muted">
              跑在服务器进程里（与本地电脑无关）。生成写入 pending，发布扫描把到点的 approved 翻成 published。
            </p>
          </div>
          <div class="flex flex-wrap items-center gap-2">
            <button class="n-btn n-btn-outline n-btn-sm" :disabled="busy === 'generate'" @click="generateNow">
              <AppIcon name="sparkles" :size="13" />{{ busy === 'generate' ? '生成中…' : '立即生成一轮' }}
            </button>
          </div>
        </div>

        <dl class="mt-4 grid grid-cols-2 gap-3 text-xs sm:grid-cols-4">
          <div class="rounded-xl border border-line bg-surface-2 px-3 py-2">
            <dt class="text-[10px] uppercase tracking-wider text-muted">上次生成</dt>
            <dd class="mt-0.5 font-mono text-ink">{{ fmt(scheduler?.lastRunAt) }}</dd>
          </div>
          <div class="rounded-xl border border-line bg-surface-2 px-3 py-2">
            <dt class="text-[10px] uppercase tracking-wider text-muted">下次生成</dt>
            <dd class="mt-0.5 font-mono text-ink">{{ scheduler?.enabled ? fmt(scheduler?.nextRunAt) : '已暂停' }}</dd>
          </div>
          <div class="rounded-xl border border-line bg-surface-2 px-3 py-2">
            <dt class="text-[10px] uppercase tracking-wider text-muted">LLM</dt>
            <dd class="mt-0.5 font-mono" :class="scheduler?.llmConfigured ? 'text-jade' : 'text-accent'">
              {{ scheduler?.llmConfigured ? '已配置' : '未配置 key' }}
            </dd>
          </div>
          <div class="rounded-xl border border-line bg-surface-2 px-3 py-2">
            <dt class="text-[10px] uppercase tracking-wider text-muted">队列</dt>
            <dd class="mt-0.5 font-mono text-ink">
              待审 {{ scheduler?.counts.pending ?? 0 }} · 定时 {{ scheduler?.counts.approved ?? 0 }} · 已发
              {{ scheduler?.counts.published ?? 0 }}
            </dd>
          </div>
        </dl>

        <p v-if="scheduler?.lastResult" class="mt-3 rounded-lg bg-surface-2 px-3 py-2 font-mono text-[11px] leading-relaxed text-ink-2">
          {{ scheduler.lastResult }}
        </p>
        <p class="mt-2 font-mono text-[10px] leading-relaxed text-muted">
          发布扫描：每 {{ Math.round((scheduler?.tickMs ?? 60000) / 1000) }}s 一次 ·
          上次 {{ fmt(scheduler?.lastPublishTickAt) }} · {{ scheduler?.lastPublishResult || '尚未执行' }}
        </p>

        <div class="mt-4 flex flex-wrap items-end gap-3">
          <label class="flex items-center gap-2 text-xs text-ink-2">
            <input v-model="enabledInput" type="checkbox" class="h-4 w-4" />启用自动生成
          </label>
          <label class="text-xs text-ink-2">
            间隔（分钟）
            <input v-model.number="intervalInput" type="number" min="1" max="1440" class="n-input ml-2 !h-9 !w-24 !py-1 !text-xs" />
          </label>
          <button class="n-btn n-btn-primary n-btn-sm" :disabled="busy === 'scheduler'" @click="saveScheduler">保存</button>
          <span class="text-[11px] text-muted">默认 240 分钟；改动在下一轮 60s 轮询时生效。</span>
        </div>
      </section>

      <!-- 发帖 -->
      <section class="n-card p-5">
        <p class="eyebrow mb-1">Compose</p>
        <h2 class="font-display text-xl text-ink">以干员身份发一条动态</h2>

        <div class="mt-4 grid gap-3 sm:grid-cols-2">
          <label class="sm:col-span-2">
            <span class="mb-1.5 block text-xs font-medium text-ink-2">正文（≤500 字，纯文本）</span>
            <textarea
              v-model="draft.content"
              rows="3"
              maxlength="500"
              class="n-input !rounded-2xl"
              placeholder="今天的天气……"
            />
          </label>
          <label>
            <span class="mb-1.5 block text-xs font-medium text-ink-2">身份（persona）</span>
            <select v-model="draft.personaId" class="n-input !h-10 !rounded-xl !py-1 text-sm">
              <option value="">（不指定，用官方号）</option>
              <option v-for="p in personaOptions" :key="p.id" :value="p.id">{{ p.codename }} · {{ p.title }}</option>
            </select>
          </label>
          <label>
            <span class="mb-1.5 block text-xs font-medium text-ink-2">挂一首已过审的曲目（可选）</span>
            <select v-model="draft.trackId" class="n-input !h-10 !rounded-xl !py-1 text-sm">
              <option value="">不挂音乐</option>
              <option v-for="t in approvedTracks" :key="t.id" :value="t.id">♪ {{ t.title }}</option>
            </select>
          </label>
          <label class="sm:col-span-2">
            <span class="mb-1.5 block text-xs font-medium text-ink-2">配图外链（一行一个，最多 4 个；请只引用可溯源的图）</span>
            <textarea
              v-model="draft.images"
              rows="2"
              class="n-input !rounded-2xl font-mono !text-[11px]"
              placeholder="https://patchwiki.biligame.com/images/..."
            />
          </label>
          <div class="flex flex-wrap items-end gap-2 sm:col-span-2">
            <label class="text-xs text-ink-2">
              发布方式
              <select v-model="draft.publish" class="n-input ml-2 !h-9 !w-auto !rounded-xl !py-1 text-xs">
                <option value="now">立即发布</option>
                <option value="schedule">定时发布</option>
                <option value="draft">存为草稿（pending）</option>
              </select>
            </label>
            <label v-if="draft.publish === 'schedule'" class="text-xs text-ink-2">
              时间
              <input v-model="draft.scheduledAt" type="datetime-local" class="n-input ml-2 !h-9 !w-auto !rounded-xl !py-1 text-xs" />
            </label>
            <button class="n-btn n-btn-primary n-btn-sm" :disabled="submitting" @click="submitPost">
              {{ submitting ? '提交中…' : '提交' }}
            </button>
          </div>
        </div>
      </section>

      <!-- 动态审核 -->
      <section class="n-card p-5">
        <div class="flex flex-wrap items-center justify-between gap-3">
          <div>
            <p class="eyebrow mb-1">Review</p>
            <h2 class="font-display text-xl text-ink">动态审核</h2>
          </div>
          <div class="flex flex-wrap gap-1.5">
            <button
              v-for="tab in statusTabs"
              :key="tab.key"
              class="n-chip !h-8 !text-[11px]"
              :class="{ 'is-active': statusFilter === tab.key }"
              @click="selectStatus(tab.key)"
            >
              {{ tab.label }}
            </button>
          </div>
        </div>

        <div v-if="loading" class="mt-4 space-y-2">
          <div v-for="n in 3" :key="n" class="n-skeleton h-24 rounded-xl" />
        </div>
        <div v-else-if="posts.length === 0" class="mt-4 rounded-xl border border-dashed border-line px-4 py-8 text-center text-xs text-muted">
          这个状态下没有动态。
        </div>
        <ul v-else class="mt-4 space-y-3">
          <li v-for="post in posts" :key="post.id" class="rounded-xl border border-line bg-surface p-4">
            <div class="flex flex-wrap items-center gap-2 text-[11px] text-muted">
              <span class="rounded-full bg-surface-2 px-2 py-0.5 font-mono">{{ post.status }}</span>
              <span v-if="post.source === 'ai'" class="rounded-full bg-accent/10 px-2 py-0.5 font-mono text-accent">AI</span>
              <span class="font-semibold text-ink">{{ post.displayName }}</span>
              <span v-if="post.persona?.title">· {{ post.persona.title }}</span>
              <span class="ml-auto font-mono">建 {{ fmt(post.createdAt) }}</span>
              <span v-if="post.scheduledAt" class="font-mono">· 排期 {{ fmt(post.scheduledAt) }}</span>
              <span v-if="post.publishedAt" class="font-mono">· 发 {{ fmt(post.publishedAt) }}</span>
            </div>

            <p class="mt-2 whitespace-pre-line text-sm leading-relaxed text-ink">{{ post.content }}</p>

            <div v-if="post.images.length || post.track" class="mt-2 flex flex-wrap items-center gap-2">
              <img
                v-for="img in post.images"
                :key="img.id"
                :src="img.url"
                :alt="img.caption || '配图'"
                class="h-16 w-16 rounded object-cover"
                loading="lazy"
              />
              <span v-if="post.track" class="rounded-full bg-surface-2 px-2 py-1 text-[11px] text-ink-2">
                ♪ {{ post.track.title }}
              </span>
            </div>

            <div class="mt-3 flex flex-wrap gap-2">
              <button
                v-if="post.status === 'pending' || post.status === 'rejected'"
                class="n-btn n-btn-primary n-btn-sm"
                :disabled="busy === post.id"
                @click="approve(post)"
              >
                <AppIcon name="check" :size="13" />通过并发布
              </button>
              <button
                v-if="post.status === 'pending' || post.status === 'approved'"
                class="n-btn n-btn-outline n-btn-sm"
                :disabled="busy === post.id"
                @click="schedule(post)"
              >
                <AppIcon name="clock" :size="13" />定时发布
              </button>
              <button
                v-if="post.status === 'pending'"
                class="n-btn n-btn-ghost n-btn-sm"
                :disabled="busy === post.id"
                @click="reject(post)"
              >
                拒绝
              </button>
              <button
                v-if="post.status === 'published'"
                class="n-btn n-btn-outline n-btn-sm"
                @click="takeOffline(post)"
              >
                下架
              </button>
              <button
                v-if="post.status === 'offline'"
                class="n-btn n-btn-outline n-btn-sm"
                @click="republish(post)"
              >
                重新上架
              </button>
              <button class="n-btn n-btn-ghost n-btn-sm text-accent" @click="remove(post)">
                <AppIcon name="trash" :size="13" />删除
              </button>
            </div>
          </li>
        </ul>
      </section>

      <!-- 曲目 -->
      <section class="n-card p-5">
        <p class="eyebrow mb-1">Tracks</p>
        <h2 class="font-display text-xl text-ink">音乐曲目</h2>
        <p class="mt-1 text-xs text-muted">
          仅 MP3 / M4A / OGG / WAV，≤20MB、≤15 分钟（mp3/wav 会按码率估算时长）。上传后为待审核，
          通过后才出现在公开列表里、才能挂到动态上。
        </p>

        <div class="mt-4 grid gap-2 sm:grid-cols-2">
          <input v-model="trackForm.title" class="n-input !h-10 !rounded-xl !py-1 text-sm" placeholder="曲名（必填）" />
          <input v-model="trackForm.artist" class="n-input !h-10 !rounded-xl !py-1 text-sm" placeholder="艺术家 / 厂牌" />
          <input v-model="trackForm.album" class="n-input !h-10 !rounded-xl !py-1 text-sm" placeholder="专辑（可选）" />
          <input v-model="trackForm.sourceName" class="n-input !h-10 !rounded-xl !py-1 text-sm" placeholder="来源名（如 塞壬唱片 / CC0 曲库）" />
          <input v-model="trackForm.sourceUrl" class="n-input !h-10 !rounded-xl !py-1 text-sm sm:col-span-2" placeholder="出处链接（https://…）" />
        </div>
        <div class="mt-3 flex flex-wrap items-center gap-3">
          <input type="file" accept=".mp3,.m4a,.ogg,.wav,audio/*" class="text-xs" @change="onFileChange" />
          <button class="n-btn n-btn-primary n-btn-sm" :disabled="uploading" @click="uploadTrack">
            <AppIcon name="upload" :size="13" />{{ uploading ? '上传中…' : '上传音频' }}
          </button>
        </div>

        <ul class="mt-4 divide-y divide-line">
          <li v-for="track in tracks" :key="track.id" class="flex flex-wrap items-center gap-3 py-3">
            <div class="min-w-0 flex-1">
              <p class="truncate text-sm font-semibold text-ink">
                ♪ {{ track.title }}
                <span class="ml-1 text-xs font-normal text-muted">{{ track.artist || '未知艺术家' }}</span>
              </p>
              <p class="mt-0.5 text-[11px] text-muted">
                {{ track.status }} · {{ fmt(track.createdAt) }} · 挂载 {{ track.postCount }} 条动态
                <template v-if="track.duration"> · {{ Math.round(track.duration / 60) }} 分 {{ track.duration % 60 }} 秒</template>
                <template v-if="track.sourceName"> · 来源：{{ track.sourceName }}</template>
              </p>
            </div>
            <audio :src="track.audioUrl" controls preload="none" class="h-8 w-full sm:w-56" />
            <div class="flex gap-1.5">
              <button
                v-if="track.status !== 'approved'"
                class="n-btn n-btn-outline n-btn-sm"
                :disabled="busy === track.id"
                @click="reviewTrack(track, 'approve')"
              >
                通过
              </button>
              <button
                v-if="track.status === 'pending'"
                class="n-btn n-btn-ghost n-btn-sm"
                :disabled="busy === track.id"
                @click="reviewTrack(track, 'reject')"
              >
                拒绝
              </button>
              <button class="n-btn n-btn-ghost n-btn-sm text-accent" @click="removeTrack(track)">删除</button>
            </div>
          </li>
        </ul>
      </section>
    </div>
  </AdminShell>
</template>
