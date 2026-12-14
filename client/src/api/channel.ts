import request from '@/utils/request'

/** 与后端 ChannelPost 出站形状对齐（见 server/src/channel/channel.service.ts toPublic） */
export interface ChannelImage {
  id: string
  url: string
  sourceUrl: string | null
  artist: string | null
  platform: string | null
  license: string | null
  caption: string | null
}

export interface ChannelTrack {
  id: string
  title: string
  artist: string | null
  album: string | null
  audioUrl: string
  coverUrl: string | null
  duration: number | null
  sourceName: string | null
  sourceUrl: string | null
}

export interface ChannelPersona {
  id: string
  codename: string
  title: string | null
  avatarUrl: string | null
  sortOrder?: number
}

export interface ChannelPost {
  id: string
  content: string
  status: string
  likeCount: number
  liked: boolean
  publishedAt: string | null
  createdAt: string
  persona: ChannelPersona | null
  author: { id: string; username: string; avatarUrl: string | null }
  displayName: string
  images: ChannelImage[]
  track: ChannelTrack | null
}

export interface ChannelStatus {
  total: number
  latestPublishedAt: string | null
  lastSeenAt: string | null
  unreadCount: number
}

export interface ChannelPostList {
  data: ChannelPost[]
  meta: { size: number; hasMore: boolean; nextBefore: string | null; total: number }
}

/**
 * ⚠️ 响应拦截器把 `{data, meta}` 提升到了信封顶层：`{code, message, data, meta}`。
 * 所以这里要分别取 `res.data.data`（数组）与 `res.data.meta`（分页信息），
 * 不能像「服务层直接返回 {data,meta}」那样再包一层 —— 否则 meta 会是 undefined。
 */
export async function fetchChannelPosts(params: {
  size?: number
  before?: string
  personaId?: string
  q?: string
  type?: 'pic' | 'text' | 'music'
} = {}): Promise<ChannelPostList> {
  const res = await request.get<{
    data: ChannelPost[]
    meta: ChannelPostList['meta']
  }>('/channel/posts', { params })
  return { data: res.data.data ?? [], meta: res.data.meta }
}

export async function fetchChannelStatus() {
  const res = await request.get<{ data: ChannelStatus }>('/channel/status')
  return res.data.data
}

export async function markChannelSeen() {
  const res = await request.post<{ data: { lastSeenAt: string; unreadCount: number } }>('/channel/seen')
  return res.data.data
}

export async function toggleChannelLike(postId: string) {
  const res = await request.post<{ data: { liked: boolean; likeCount: number } }>(
    `/channel/posts/${postId}/like`,
  )
  return res.data.data
}

export async function fetchChannelPersonas() {
  const res = await request.get<{ data: ChannelPersona[] }>('/channel/personas')
  return res.data.data
}

export async function fetchChannelTracks() {
  const res = await request.get<{ data: ChannelTrack[] }>('/channel/tracks')
  return res.data.data
}

export interface ChannelCredits {
  tracks: Array<{
    id: string
    title: string
    artist: string | null
    album: string | null
    sourceName: string | null
    sourceUrl: string | null
  }>
  images: Array<{
    id: string
    url: string
    sourceUrl: string | null
    artist: string | null
    platform: string | null
    license: string | null
    caption: string | null
    postId: string
    persona: string | null
  }>
}

export async function fetchChannelCredits() {
  const res = await request.get<{ data: ChannelCredits }>('/channel/credits')
  return res.data.data
}

// ─────────────────────────── 后台 ───────────────────────────

export interface AdminChannelPost extends ChannelPost {
  scheduledAt: string | null
  source: string
  authorId: string
  personaId: string | null
}

export interface AdminChannelTrack extends ChannelTrack {
  status: string
  uploadedBy: string
  createdAt: string
  postCount: number
}

export interface ChannelSchedulerState {
  enabled: boolean
  intervalMinutes: number
  batch: number
  llmConfigured: boolean
  lastRunAt: string | null
  nextRunAt: string | null
  lastResult: string | null
  generating: boolean
  /** 发布扫描（每分钟）的最近一次执行与结果，用来确认「扫描确实在跑」 */
  lastPublishTickAt: string | null
  lastPublishResult: string | null
  counts: { pending: number; approved: number; published: number }
  tickMs: number
}

export async function adminFetchChannelPosts(params: {
  status?: string
  page?: number
  size?: number
  q?: string
}): Promise<{ data: AdminChannelPost[]; meta: Record<string, number> }> {
  const res = await request.get<{
    data: AdminChannelPost[]
    meta: Record<string, number>
  }>('/admin/channel/posts', { params })
  return { data: res.data.data ?? [], meta: res.data.meta ?? {} }
}

export interface ChannelImageInput {
  url: string
  sourceUrl?: string
  artist?: string
  platform?: string
  license?: string
  caption?: string
}

export async function adminCreateChannelPost(body: {
  content: string
  personaId?: string | null
  /** 只贴 URL 也行（后端按「仅外链引用」处理）；带对象可以补出处与授权状态 */
  images?: Array<string | ChannelImageInput>
  trackId?: string | null
  scheduledAt?: string | null
  publish?: 'now' | 'schedule' | null
}) {
  const res = await request.post<{ data: AdminChannelPost }>('/admin/channel/posts', body)
  return res.data.data
}

export async function adminReviewChannelPost(
  id: string,
  action: 'approve' | 'reject',
  scheduledAt?: string | null,
) {
  const res = await request.post<{ data: AdminChannelPost }>(`/admin/channel/posts/${id}/review`, {
    action,
    scheduledAt,
  })
  return res.data.data
}

export async function adminPatchChannelPost(
  id: string,
  body: Record<string, unknown>,
) {
  const res = await request.patch<{ data: AdminChannelPost }>(`/admin/channel/posts/${id}`, body)
  return res.data.data
}

export async function adminDeleteChannelPost(id: string) {
  const res = await request.delete<{ data: { deleted: boolean } }>(`/admin/channel/posts/${id}`)
  return res.data.data
}

export async function adminFetchChannelPersonas() {
  const res = await request.get<{ data: Array<ChannelPersona & { isActive: boolean; promptSeed: string }> }>(
    '/admin/channel/personas',
  )
  return res.data.data
}

export async function adminFetchChannelTracks(status?: string) {
  const res = await request.get<{ data: AdminChannelTrack[] }>('/admin/channel/tracks', {
    params: status ? { status } : undefined,
  })
  return res.data.data
}

export async function adminUploadChannelTrack(form: FormData) {
  const res = await request.post<{ data: { id: string; status: string; duration: number | null } }>(
    '/admin/channel/tracks',
    form,
    { headers: { 'Content-Type': 'multipart/form-data' } },
  )
  return res.data.data
}

export async function adminReviewChannelTrack(id: string, action: 'approve' | 'reject') {
  const res = await request.post<{ data: { id: string; status: string } }>(
    `/admin/channel/tracks/${id}/review`,
    { action },
  )
  return res.data.data
}

export async function adminDeleteChannelTrack(id: string) {
  const res = await request.delete<{ data: { deleted: boolean } }>(`/admin/channel/tracks/${id}`)
  return res.data.data
}

export async function adminFetchScheduler() {
  const res = await request.get<{ data: ChannelSchedulerState }>('/admin/channel/scheduler')
  return res.data.data
}

export async function adminUpdateScheduler(body: { enabled?: boolean; intervalMinutes?: number }) {
  const res = await request.patch<{ data: ChannelSchedulerState }>('/admin/channel/scheduler', body)
  return res.data.data
}

export async function adminGenerateNow() {
  const res = await request.post<{
    data: { ok: boolean; created: number; reason?: string; summary?: string }
  }>('/admin/channel/scheduler/generate')
  return res.data.data
}
