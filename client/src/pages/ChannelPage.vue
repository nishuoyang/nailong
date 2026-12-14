<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { RouterLink, useRouter } from 'vue-router'
import ChannelPostCard from '@/components/channel/ChannelPostCard.vue'
import AppIcon from '@/components/ui/AppIcon.vue'
import {
  fetchChannelPersonas,
  fetchChannelPosts,
  fetchChannelStatus,
  markChannelSeen,
  toggleChannelLike,
  type ChannelPersona,
  type ChannelPost,
} from '@/api/channel'
import { useAuthStore } from '@/stores/auth'
import { useChannelPlayer } from '@/stores/channelPlayer'
import { useChannelUnread } from '@/stores/channelUnread'
import { useToast } from '@/composables/useToast'
import { avatarHue } from '@/utils/avatar'

type Kind = 'all' | 'pic' | 'text' | 'music'

const router = useRouter()
const auth = useAuthStore()
const player = useChannelPlayer()
const unread = useChannelUnread()
const ui = useToast()

const posts = ref<ChannelPost[]>([])
const personas = ref<ChannelPersona[]>([])
const loading = ref(true)
const loadingMore = ref(false)
const hasMore = ref(false)
const nextBefore = ref<string | null>(null)
const total = ref(0)
const unreadAtLoad = ref(0)

const kind = ref<Kind>('all')
const activePersona = ref<string | null>(null)
const query = ref('')
const appliedQuery = ref('')
const filterOpen = ref(false)

const kindOptions: Array<{ key: Kind; label: string }> = [
  { key: 'all', label: '全部' },
  { key: 'pic', label: 'Pic.' },
  { key: 'text', label: 'Text.' },
  { key: 'music', label: 'Music.' },
]

const PAGE_SIZE = 12
const kindLabel = computed(() => kindOptions.find((item) => item.key === kind.value)?.label ?? '全部')
const activePersonaName = computed(
  () => personas.value.find((persona) => persona.id === activePersona.value)?.codename ?? '',
)
const hasFilter = computed(
  () => kind.value !== 'all' || !!activePersona.value || !!appliedQuery.value,
)
const emptyText = computed(() => {
  if (appliedQuery.value) return '没有找到匹配的动态'
  if (activePersona.value) return `${activePersonaName.value} 还没有发布这类动态`
  if (kind.value !== 'all') return `还没有 ${kindLabel.value} 类型的动态`
  return '频道里暂时还没有动态'
})

const feedEl = ref<HTMLElement | null>(null)
let searchTimer: number | undefined
let masonryFrame = 0
let resizeObserver: ResizeObserver | null = null
let loadSequence = 0

async function load(reset = true) {
  const sequence = ++loadSequence
  if (reset) {
    loading.value = true
    posts.value = []
    nextBefore.value = null
  } else {
    loadingMore.value = true
  }

  try {
    const data = await fetchChannelPosts({
      size: PAGE_SIZE,
      before: reset ? undefined : (nextBefore.value ?? undefined),
      personaId: activePersona.value ?? undefined,
      q: appliedQuery.value || undefined,
      type: kind.value === 'all' ? undefined : kind.value,
    })

    if (sequence !== loadSequence) return
    posts.value = reset ? data.data : [...posts.value, ...data.data]
    hasMore.value = data.meta.hasMore
    nextBefore.value = data.meta.nextBefore
    total.value = data.meta.total
  } catch (err) {
    if (sequence !== loadSequence) return
    ui.error('动态加载失败，请稍后重试')
    console.error(err)
  } finally {
    if (sequence === loadSequence) {
      loading.value = false
      loadingMore.value = false
    }
  }
}

function resetAndLoad() {
  void load(true)
}

function selectKind(next: Kind) {
  if (kind.value === next) return
  kind.value = next
  resetAndLoad()
}

function selectPersona(id: string | null) {
  activePersona.value = activePersona.value === id ? null : id
  resetAndLoad()
}

function clearFilters() {
  kind.value = 'all'
  activePersona.value = null
  query.value = ''
  appliedQuery.value = ''
  resetAndLoad()
}

async function loadMore() {
  if (!hasMore.value || loadingMore.value) return
  await load(false)
}

watch(query, (value) => {
  window.clearTimeout(searchTimer)
  searchTimer = window.setTimeout(() => {
    const next = value.trim()
    if (next === appliedQuery.value) return
    appliedQuery.value = next
    resetAndLoad()
  }, 300)
})

async function onLike(id: string) {
  const post = posts.value.find((item) => item.id === id)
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

function goBack() {
  if (window.history.length > 1) router.back()
  else void router.push('/')
}

function closePanelOnEscape(event: KeyboardEvent) {
  if (event.key === 'Escape') filterOpen.value = false
}

function applyMasonry() {
  const grid = feedEl.value
  if (!grid) return
  const cards = [...grid.querySelectorAll<HTMLElement>(':scope > .ak-card')]
  if (cards.length === 0) return

  const gridStyle = getComputedStyle(grid)
  const rowGap = Number.parseFloat(gridStyle.rowGap) || 0
  const columns = Math.max(1, gridStyle.gridTemplateColumns.split(/\s+/).filter(Boolean).length)

  cards.forEach((card) => {
    card.style.gridColumn = ''
    card.style.gridRowStart = ''
    card.style.gridRowEnd = ''
  })
  const heights = cards.map((card) => card.getBoundingClientRect().height)
  const cursors = Array.from({ length: columns }, () => 1)

  // 原版按奇偶列分别向下堆叠：第 0、2、4… 张留在左列，第 1、3、5… 张留在右列。
  // 显式计算每条列的下一行，避免 CSS 自动排布把第三张塞到较短的右列。
  cards.forEach((card, index) => {
    const columnIndex = index % columns
    const start = cursors[columnIndex]
    const span = Math.ceil((heights[index] + rowGap) / (1 + rowGap))
    const rowSpan = Math.max(1, span)
    card.style.gridColumn = String(columnIndex + 1)
    card.style.gridRowStart = String(start)
    card.style.gridRowEnd = String(start + rowSpan)
    cursors[columnIndex] = start + rowSpan
  })
}

function scheduleMasonry() {
  window.cancelAnimationFrame(masonryFrame)
  masonryFrame = window.requestAnimationFrame(applyMasonry)
}

function observeCards() {
  const grid = feedEl.value
  resizeObserver?.disconnect()
  if (!grid) return

  resizeObserver = new ResizeObserver(scheduleMasonry)
  resizeObserver.observe(grid)
  grid.querySelectorAll('.ak-card').forEach((card) => resizeObserver?.observe(card))
  scheduleMasonry()
}

watch(
  posts,
  async () => {
    await nextTick()
    observeCards()
  },
  { flush: 'post' },
)

onMounted(async () => {
  player.restore()
  window.addEventListener('keydown', closePanelOnEscape)
  void Promise.all([
    fetchChannelPersonas()
      .then((rows) => (personas.value = rows))
      .catch(() => (personas.value = [])),
    fetchChannelStatus()
      .then((status) => {
        unreadAtLoad.value = auth.isLoggedIn ? status.unreadCount : 0
      })
      .catch(() => (unreadAtLoad.value = 0)),
  ])
  await load()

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

onBeforeUnmount(() => {
  window.clearTimeout(searchTimer)
  window.cancelAnimationFrame(masonryFrame)
  resizeObserver?.disconnect()
  window.removeEventListener('keydown', closePanelOnEscape)
})
</script>

<template>
  <div class="ak-channel">
    <div class="ak-scene" aria-hidden="true">
      <div class="ak-scene__grid" />
      <div class="ak-scene__stars">✳ ✳ ✳ ✳ ✳ ✳ ✳</div>
      <div class="ak-scene__outline">RHODES ISLAND COMMUNICATION CHANNEL</div>
      <div class="ak-scene__orbit" />
      <div class="ak-scene__copy ak-scene__copy--one">
        LINK UP AND LIVE REAL.<br />
        INTRODUCING THE RHODES ISLAND COMMUNICATION CHANNEL (RICC):
      </div>
      <div class="ak-scene__copy ak-scene__copy--two">
        OUR OPERATORS DEMAND FOR SOCIAL CONNECTION.
      </div>
    </div>

    <header class="ak-topbar">
      <button class="ak-topbar__back" aria-label="返回上一页" @click="goBack">
        <AppIcon name="arrow-left" :size="38" :stroke-width="2.2" />
      </button>
      <span class="ak-topbar__mark" aria-hidden="true"><i /><b /></span>
      <span class="ak-topbar__slash" aria-hidden="true">-/</span>
      <span class="ak-topbar__copy">
        <span>Rhodes Island</span>
        <strong>Communication Channel.</strong>
      </span>
      <span v-if="unreadAtLoad > 0" class="ak-topbar__unread" :aria-label="`${unreadAtLoad} 条未读`" />
    </header>

    <main class="ak-stage">
      <div v-if="loading" class="ak-feed" aria-label="动态加载中">
        <div v-for="n in 4" :key="n" class="ak-skeleton" />
      </div>

      <div v-else-if="posts.length === 0" class="ak-empty">
        <span class="ak-empty__mark" aria-hidden="true">:/</span>
        <b>{{ emptyText }}</b>
        <button v-if="hasFilter" class="ak-empty__clear" @click="clearFilters">清除筛选</button>
      </div>

      <div v-else ref="feedEl" class="ak-feed">
        <ChannelPostCard
          v-for="(post, index) in posts"
          :key="post.id"
          :post="post"
          :eager="index < 2"
          @like="onLike"
          @media-load="scheduleMasonry"
        />
      </div>

      <div v-if="hasMore && !loading" class="ak-load-more">
        <button :disabled="loadingMore" @click="loadMore">
          {{ loadingMore ? '读取中...' : '读取更早动态' }}
        </button>
      </div>
    </main>

    <div class="ak-filter-wrap">
      <button
        class="ak-filter-toggle"
        :aria-expanded="filterOpen"
        aria-controls="channel-filter-panel"
        @click="filterOpen = !filterOpen"
      >
        <span class="ak-filter-bubbles" aria-hidden="true"><i /><i /><i /><i /></span>
        <span class="ak-filter-toggle__label">{{ activePersonaName || kindLabel }}</span>
        <span v-if="unreadAtLoad > 0" class="ak-filter-toggle__dot" />
      </button>

      <section v-if="filterOpen" id="channel-filter-panel" class="ak-filter-panel">
        <header class="ak-filter-panel__head">
          <span>筛选动态</span>
          <button aria-label="关闭筛选" @click="filterOpen = false">
            <AppIcon name="close" :size="17" />
          </button>
        </header>

        <label class="ak-filter-search">
          <AppIcon name="search" :size="17" />
          <input v-model="query" type="search" placeholder="搜索正文或干员代号" />
          <button v-if="query" type="button" aria-label="清空搜索" @click="query = ''">
            <AppIcon name="close" :size="14" />
          </button>
        </label>

        <div class="ak-filter-section">
          <span class="ak-filter-section__title">内容</span>
          <div class="ak-kind-grid">
            <button
              v-for="option in kindOptions"
              :key="option.key"
              :class="{ 'is-active': kind === option.key }"
              @click="selectKind(option.key)"
            >
              {{ option.label }}
            </button>
          </div>
        </div>

        <div class="ak-filter-section">
          <span class="ak-filter-section__title">发言人</span>
          <div class="ak-persona-grid">
            <button
              v-for="persona in personas"
              :key="persona.id"
              class="ak-persona-chip"
              :class="{ 'is-active': activePersona === persona.id }"
              @click="selectPersona(persona.id)"
            >
              <span
                class="ak-persona-chip__avatar"
                :class="{ 'is-portrait': /Pack_|800px-Pack/i.test(persona.avatarUrl ?? '') }"
                :style="{
                  background: persona.avatarUrl
                    ? '#d8edef'
                    : `linear-gradient(140deg, hsl(${avatarHue(persona.codename)} 55% 52%), hsl(${(avatarHue(persona.codename) + 34) % 360} 48% 38%))`,
                }"
              >
                <img v-if="persona.avatarUrl" :src="persona.avatarUrl" :alt="persona.codename" loading="lazy" />
                <template v-else>{{ persona.codename.slice(0, 1) }}</template>
              </span>
              <span>{{ persona.codename }}</span>
            </button>
          </div>
        </div>

        <footer class="ak-filter-panel__foot">
          <span>共 {{ total }} 条</span>
          <button v-if="hasFilter" type="button" class="ak-filter-clear" @click="clearFilters">清除筛选</button>
          <RouterLink to="/channel/credits">来源与致谢</RouterLink>
        </footer>
      </section>
    </div>
  </div>
</template>
