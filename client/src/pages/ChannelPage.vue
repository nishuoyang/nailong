<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { RouterLink } from 'vue-router'
import ChannelPostCard from '@/components/channel/ChannelPostCard.vue'
import AppIcon from '@/components/ui/AppIcon.vue'
import {
  fetchChannelPosts,
  fetchChannelPersonas,
  fetchChannelStatus,
  fetchChannelTracks,
  markChannelSeen,
  toggleChannelLike,
  type ChannelPersona,
  type ChannelPost,
  type ChannelTrack,
} from '@/api/channel'
import { useAuthStore } from '@/stores/auth'
import { useChannelPlayer } from '@/stores/channelPlayer'
import { useChannelUnread } from '@/stores/channelUnread'
import { useToast } from '@/composables/useToast'
import { avatarHue } from '@/utils/avatar'

/**
 * 罗德岛动态频道 — 时间线。
 *
 * 这一页的数据流刻意写得很直白（ref + 手写加载），没有套 vue-query：
 * 点赞是乐观更新、翻页是游标分页、筛选是「类型 + 角色 + 关键词」三者叠加，
 * 用缓存库反而要绕着它的默认行为写一堆 refetch/invalidate。
 */
type Tab = 'all' | 'music' | 'pic' | 'text'

const auth = useAuthStore()
const player = useChannelPlayer()
const unread = useChannelUnread()
const ui = useToast()

const posts = ref<ChannelPost[]>([])
const personas = ref<ChannelPersona[]>([])
const tracks = ref<ChannelTrack[]>([])
const loading = ref(true)
const loadingMore = ref(false)
const hasMore = ref(false)
const nextBefore = ref<string | null>(null)
const total = ref(0)
const unreadAtLoad = ref(0)

const tab = ref<Tab>('all')
const activePersona = ref<string | null>(null)
const query = ref('')
const appliedQuery = ref('')

const tabs: Array<{ key: Tab; label: string }> = [
  { key: 'all', label: '全部动态' },
  { key: 'music', label: '音乐' },
  { key: 'pic', label: '配图' },
  { key: 'text', label: '文字' },
]

const filtered = computed(() => {
  let list = posts.value
  if (tab.value === 'music') list = list.filter((p) => !!p.track)
  if (tab.value === 'pic') list = list.filter((p) => p.images.length > 0)
  if (tab.value === 'text') list = list.filter((p) => p.images.length === 0 && !p.track)
  return list
})

const countText = computed(() => {
  const n = filtered.value.length
  if (tab.value === 'all' && !activePersona.value && !appliedQuery.value) {
    return `共 ${total.value} 条`
  }
  return `筛选出 ${n} 条`
})

const nowPlaying = computed(() => player.current ?? tracks.value[0] ?? null)

const personaCounts = computed(() => {
  const map = new Map<string, number>()
  for (const post of posts.value) {
    if (!post.persona) continue
    map.set(post.persona.id, (map.get(post.persona.id) ?? 0) + 1)
  }
  return map
})

const PAGE_SIZE = 12

async function load(reset = true) {
  if (reset) {
    loading.value = true
    posts.value = []
    nextBefore.value = null
  } else {
    loadingMore.value = true
  }
  try {
    // 筛选态一次取够（频道内容量小），避免「筛选后翻页翻空」
    const filteredMode = tab.value !== 'all' || !!activePersona.value || !!appliedQuery.value
    const data = await fetchChannelPosts({
      size: filteredMode ? 60 : PAGE_SIZE,
      before: reset ? undefined : (nextBefore.value ?? undefined),
      personaId: activePersona.value ?? undefined,
      q: appliedQuery.value || undefined,
    })
    posts.value = reset ? data.data : [...posts.value, ...data.data]
    hasMore.value = filteredMode ? false : data.meta.hasMore
    nextBefore.value = data.meta.nextBefore
    total.value = data.meta.total
  } catch (err) {
    ui.error('动态加载失败，请稍后重试')
    console.error(err)
  } finally {
    loading.value = false
    loadingMore.value = false
  }
}

async function loadMore() {
  if (!hasMore.value || loadingMore.value) return
  await load(false)
}

function selectTab(key: Tab) {
  if (tab.value === key) return
  tab.value = key
  activePersona.value = null
  void load()
}

function selectPersona(id: string | null) {
  activePersona.value = activePersona.value === id ? null : id
  void load()
}

// 关键词搜索：300ms 防抖，走服务端过滤（数据量大时也成立），不额外造本地索引
let searchTimer: number | undefined
watch(query, (value) => {
  window.clearTimeout(searchTimer)
  searchTimer = window.setTimeout(() => {
    const next = value.trim()
    if (next === appliedQuery.value) return
    appliedQuery.value = next
    void load()
  }, 300)
})

function clearQuery() {
  query.value = ''
}

/**
 * 点赞：先改本地再发请求（乐观更新），失败回滚。
 * 未登录时直接提示登录 —— 让按钮看起来「能点但没反应」是最差的选择。
 */
async function onLike(id: string) {
  const post = posts.value.find((p) => p.id === id)
  if (!post) return
  if (!auth.isLoggedIn) {
    ui.info('登录后才能点赞')
    return
  }

  const before = { liked: post.liked, likeCount: post.likeCount }
  post.liked = !post.liked
  post.likeCount = Math.max(0, post.likeCount + (post.liked ? 1 : -1))

  try {
    const result = await toggleChannelLike(id)
    post.liked = result.liked
    post.likeCount = result.likeCount
  } catch {
    post.liked = before.liked
    post.likeCount = before.likeCount
    ui.error('点赞失败，请稍后重试')
  }
}

function previewTrack(track: ChannelTrack) {
  player.playTrack(track)
}

onMounted(async () => {
  player.restore()
  void Promise.all([
    fetchChannelPersonas()
      .then((rows) => (personas.value = rows))
      .catch(() => (personas.value = [])),
    fetchChannelTracks()
      .then((rows) => (tracks.value = rows))
      .catch(() => (tracks.value = [])),
    fetchChannelStatus()
      .then((status) => {
        // 游客没有已读水位：服务端给的「最近 24 小时条数」对游客没有意义，
        // 直接显示成「10 条新动态」只会让人困惑。红点只服务登录用户。
        unreadAtLoad.value = auth.isLoggedIn ? status.unreadCount : 0
      })
      .catch(() => (unreadAtLoad.value = 0)),
  ])
  await load()

  // 看过就算读过：把水位推到当前时刻，顶部导航的红点随之消失
  if (auth.isLoggedIn) {
    window.setTimeout(() => {
      markChannelSeen()
        .then(() => {
          unread.clear()
          unreadAtLoad.value = 0
        })
        .catch(() => void 0)
    }, 1200)
  }
})

onBeforeUnmount(() => window.clearTimeout(searchTimer))
</script>

<template>
  <div class="ridc">
    <!-- 背景场景（纯装饰） -->
    <div class="ridc-scene" aria-hidden="true">
      <div class="ridc-grid" />
      <div class="ridc-stars">· · · ✦ · · · ·</div>
      <div class="ridc-outline">RHODES ISLAND · COMM CH.</div>
      <div class="ridc-orbit" />
    </div>

    <header class="ridc-head">
      <p class="ridc-head__kicker">Rhodes Island · Internal Network</p>
      <h1 class="ridc-head__title">罗德岛<span>动态频道</span></h1>
      <p class="ridc-head__en">/ Communication Channel. // 仅博士可见</p>
      <div class="ridc-head__meta">
        <span class="ridc-head__dot"><i />信号正常 · 加密频道 CH-04</span>
        <!-- 桌面上计数在工具栏里（与蓝本一致）；窄屏工具栏的计数会隐藏，这里补一个 -->
        <span class="sm:hidden">{{ countText }}</span>
        <span v-if="unreadAtLoad > 0" class="ridc-head__dot">
          <i />{{ unreadAtLoad }} 条新动态
        </span>
        <RouterLink to="/channel/credits" class="text-[11px] underline underline-offset-2">
          素材来源与致谢
        </RouterLink>
      </div>
    </header>

    <div class="ridc-layout">
      <!-- 左导航 -->
      <nav class="ridc-nav" aria-label="频道导航">
        <span class="ridc-nav__label">Channel</span>
        <button
          v-for="item in tabs"
          :key="item.key"
          class="ridc-nav__item"
          :class="{ 'is-active': tab === item.key && !activePersona }"
          @click="selectTab(item.key)"
        >
          <i />
          {{ item.label }}
          <span class="ridc-nav__count">{{ item.key === 'music' ? tracks.length : '' }}</span>
        </button>
        <span class="ridc-nav__label mt-2">Routes</span>
        <RouterLink to="/channel/credits" class="ridc-nav__item ridc-nav__item--secondary no-underline">
          <i />来源致谢
        </RouterLink>
        <RouterLink to="/" class="ridc-nav__item ridc-nav__item--secondary no-underline">
          <i />返回主站
        </RouterLink>
        <p class="ridc-nav__foot">
          非官方同人频道，内容由管理员审核后发布。仅可点赞，不设评论区。
          <RouterLink to="/channel/credits">版权与撤下通道 →</RouterLink>
        </p>
      </nav>

      <!-- 中间：时刻线 -->
      <div class="ridc-main">
        <section class="ridc-intro">
          <h2>频道介绍</h2>
          <p>
            留舰与驻外干员的生活记录。只能在舰内网看到，只能点赞 —— 没有评论、没有转发、不能存图。
            所有动态经管理员审核后发布，AI 辅助内容同样要走人工过审。
          </p>
        </section>

        <div class="ridc-toolbar">
          <RouterLink to="/channel/credits" class="ridc-toolbar__about">
            <AppIcon name="info" :size="14" />关于这个频道
          </RouterLink>

          <label class="ridc-search">
            <span class="sr-only">搜索动态</span>
            <input
              v-model="query"
              type="search"
              :placeholder="activePersona ? '在该干员的动态里搜索…' : '搜索正文或干员代号…'"
            />
            <button v-if="query" aria-label="清空搜索" @click="clearQuery">
              <AppIcon name="close" :size="14" />
            </button>
            <span v-else class="absolute right-3 ridc-t-faint"><AppIcon name="search" :size="14" /></span>
          </label>

          <span class="ridc-count">{{ countText }}</span>
        </div>

        <!-- 已选角色：给一个显式的「清除筛选」，否则用户会以为内容变少了 -->
        <div v-if="activePersona" class="mb-3 flex items-center gap-2 text-[12px] ridc-t-muted">
          <span>正在看：{{ personas.find((p) => p.id === activePersona)?.codename }}</span>
          <button class="rounded-full ridc-surface px-2 py-0.5 text-[11px]" @click="selectPersona(null)">
            清除筛选
          </button>
        </div>

        <div v-if="loading" class="ridc-feed">
          <div v-for="n in 4" :key="n" class="ridc-skel" />
        </div>

        <div v-else-if="filtered.length === 0" class="ridc-feed">
          <div class="ridc-empty">
            <b>这里暂时没有动态</b>
            <span>
              {{ appliedQuery ? '换个关键词试试' : '新内容由管理员审核后发布，晚点再来看看' }}
            </span>
          </div>
        </div>

        <div v-else class="ridc-feed">
          <ChannelPostCard v-for="post in filtered" :key="post.id" :post="post" @like="onLike" />
        </div>

        <div v-if="hasMore && !loading" class="mt-5 flex justify-center">
          <button
            class="inline-flex items-center gap-2 rounded-full border border-white/70 ridc-surface px-4 py-2 text-[12px] ridc-t-strong shadow-sm transition hover:bg-white disabled:opacity-60"
            :disabled="loadingMore"
            @click="loadMore"
          >
            <AppIcon name="arrow-down" :size="14" />
            {{ loadingMore ? '加载中…' : '加载更早的动态' }}
          </button>
        </div>

        <p v-if="!hasMore && filtered.length > 0" class="mt-6 text-center text-[11px] tracking-[0.2em] ridc-t-faint">
          — 已经到底啦 —
        </p>
      </div>

      <!-- 右栏 -->
      <aside class="ridc-side">
        <section class="ridc-widget">
          <h2 class="ridc-widget__title"><i />塞壬唱片 · 在播</h2>
          <button v-if="nowPlaying" class="ridc-widget__now" @click="previewTrack(nowPlaying)">
            <span class="ridc-widget__disc" :class="{ 'is-playing': player.playing }">
              <AppIcon :name="player.playing ? 'pause' : 'music'" :size="14" />
            </span>
            <span class="ridc-widget__track">
              <b>{{ nowPlaying.title }}</b>
              <span>{{ nowPlaying.artist || '未知艺术家' }}</span>
            </span>
          </button>
          <p v-else class="text-[12px] leading-relaxed ridc-t-muted">
            还没有可试听的曲目。管理员上传并通过审核后，会出现在这里。
          </p>
          <p class="mt-2 text-[10px] leading-relaxed ridc-t-faint">
            站内完整播放 · 切页不中断 · {{ tracks.length }} 首可试听
          </p>
        </section>

        <section class="ridc-widget">
          <h2 class="ridc-widget__title"><i />频道干员</h2>
          <div class="ridc-roles">
            <button
              v-for="persona in personas"
              :key="persona.id"
              class="ridc-role"
              :class="{ 'is-active': activePersona === persona.id }"
              @click="selectPersona(persona.id)"
            >
              <span
                class="ridc-avatar !h-7 !w-7 !text-[11px]"
                :style="{
                  background: `linear-gradient(140deg, hsl(${avatarHue(persona.codename)} 46% 52%), hsl(${(avatarHue(persona.codename) + 34) % 360} 44% 40%))`,
                  borderColor: 'transparent',
                }"
              >
                {{ persona.codename.slice(0, 1) }}
              </span>
              <span class="ridc-role__name">{{ persona.codename }}</span>
              <span class="ridc-role__n">{{ personaCounts.get(persona.id) ?? 0 }}</span>
            </button>
          </div>
        </section>

        <section class="ridc-widget">
          <h2 class="ridc-widget__title"><i />频道规则</h2>
          <ul class="list-none space-y-1.5 p-0 text-[11px] leading-relaxed ridc-t-muted">
            <li>· 只能点赞，没有评论、没有转发、不能存图。</li>
            <li>· 所有内容经管理员审核后才公开。</li>
            <li>· 二创配图为外链引用，版权归原作者。</li>
            <li>· 权利人可要求 48 小时内撤下。</li>
          </ul>
        </section>
      </aside>
    </div>

    <footer class="ridc-foot">
      <b>关于本站</b> · 这是个人非商业同人项目，与鹰角网络 / Yostar 无隶属关系，未获官方授权。
      干员形象、名称与音乐版权归原权利人所有；二创配图以外链方式引用并标注出处。
      本站无广告、无打赏、无付费内容。若您是权利人并希望撤下内容，请通过
      <RouterLink to="/channel/credits">来源与致谢页</RouterLink> 的渠道联系，我们承诺 48 小时内处理。
    </footer>
  </div>
</template>
