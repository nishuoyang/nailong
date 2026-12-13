<script setup lang="ts">
import { computed, nextTick, onMounted, ref, watch } from 'vue'
import AppIcon from '@/components/ui/AppIcon.vue'
import ChannelAuthorBadge from '@/components/channel/ChannelAuthorBadge.vue'
import { formatClock, useChannelPlayer } from '@/stores/channelPlayer'
import type { ChannelPost } from '@/api/channel'

/**
 * 一条动态卡片。
 *
 * 结构照 BWIKI 蓝本：类型标签 → 封面（作者 overlay）→ 正文 → 音乐卡 → 点赞行。
 * 三处刻意的改动（都在对账台账里记过）：
 *   1. 纯文字动态也有「封面」——引文样式，否则两列瀑布里会出现一半卡片只有三行字的高矮差；
 *   2. 立绘用 contain + 冰蓝渐层（原图是透明 PNG，cover 会把人裁掉）；
 *   3. 配图右下角常驻出处角标（二创外链必须可追溯，不能只在致谢页里找）。
 */
const props = defineProps<{ post: ChannelPost }>()
const emit = defineEmits<{ (e: 'like', id: string): void }>()

const player = useChannelPlayer()

const expanded = ref(false)
const bump = ref(false)
/**
 * 「展开全文」只在**真的被截断**时出现。
 *
 * 早先用「字符数 > 160」当判据，结果一条 90 字、已经完整显示的动态下面也挂着
 * 「展开全文」—— 点开什么都不会变，是纯噪声。改成量 DOM：折叠状态下
 * scrollHeight 明显大于 clientHeight 才算溢出。
 * 只存一个布尔而不是每次渲染都量，避免在渲染期间读写布局导致抖动。
 */
const bodyEl = ref<HTMLElement | null>(null)
const clampable = ref(false)

function measureClamp() {
  const el = bodyEl.value
  if (!el || expanded.value) return
  // 注意：量的时候元素**必须已经处于折叠状态**（模板里 `!expanded` 时无条件加 clamp 类）。
  // 如果像第一版那样「先量再决定要不要 clamp」，未折叠时 scrollHeight === clientHeight，
  // 永远量不出溢出 —— 那个版本的结果是「展开全文」按钮再也不会出现。
  clampable.value = el.scrollHeight - el.clientHeight > 4
}

onMounted(() => nextTick(measureClamp))
watch(
  () => props.post.content,
  () => {
    expanded.value = false
    clampable.value = false
    void nextTick(measureClamp)
  },
)

const type = computed(() => {
  if (props.post.track) return 'Music.'
  if (props.post.images.length > 0) return 'Pic.'
  return 'Text.'
})

const wide = computed(() => type.value !== 'Pic.')
const cover = computed(() => props.post.images[0] ?? null)
/** 立绘是透明 PNG：URL 里带 Pack 字样或 caption 标注了「立绘」时按立绘渲染 */
const isArt = computed(() => /立绘/i.test(cover.value?.caption ?? ''))

const displayName = computed(() => props.post.displayName)

const isCurrent = computed(() => !!props.post.track && player.current?.id === props.post.track.id)
const isPlayingThis = computed(() => isCurrent.value && player.playing)

const timeText = computed(() => {
  const raw = props.post.publishedAt ?? props.post.createdAt
  const date = new Date(raw)
  if (Number.isNaN(date.getTime())) return ''
  const diff = Date.now() - date.getTime()
  if (diff < 60_000) return '刚刚'
  if (diff < 3600_000) return `${Math.floor(diff / 60_000)} 分钟前`
  if (diff < 86400_000) return `${Math.floor(diff / 3600_000)} 小时前`
  if (diff < 7 * 86400_000) return `${Math.floor(diff / 86400_000)} 天前`
  return `${date.getMonth() + 1} 月 ${date.getDate()} 日`
})

function toggleExpand() {
  expanded.value = !expanded.value
  // 收起后要重新判断一次是否还溢出（字体/宽度可能变过）
  if (!expanded.value) void nextTick(measureClamp)
}

function onLike() {
  bump.value = true
  window.setTimeout(() => (bump.value = false), 340)
  emit('like', props.post.id)
}

function onPlay() {
  if (!props.post.track) return
  player.playTrack({ ...props.post.track, postId: props.post.id })
}
</script>

<template>
  <article class="ridc-post" :class="{ 'ridc-post--wide': wide && type !== 'Music.', 'ridc-post--music': type === 'Music.' }">
    <div class="ridc-type"><b>{{ type }}</b></div>

    <!-- 封面 -->
    <div
      class="ridc-cover"
      :class="{ 'ridc-cover--art': isArt, 'ridc-cover--plate': !cover }"
    >
      <template v-if="cover">
        <img
          :src="cover.url"
          :alt="cover.caption || `${displayName} 的动态配图`"
          loading="lazy"
          decoding="async"
        />
        <a
          v-if="cover.sourceUrl"
          class="ridc-credit"
          :href="cover.sourceUrl"
          target="_blank"
          rel="noopener noreferrer nofollow"
          :title="`出处：${cover.sourceUrl}`"
        >
          {{ cover.artist || '出处' }} ↗
        </a>
      </template>
      <div v-else class="ridc-plate">
        <span class="ridc-plate__mark">{{ type === 'Music.' ? '♫ MUSIC.' : 'TEXT.' }}</span>
        <span class="ridc-plate__line" aria-hidden="true" />
        <span class="ridc-plate__hint">{{ type === 'Music.' ? '站内试听' : '日常记录' }}</span>
      </div>

      <ChannelAuthorBadge
        v-if="cover"
        class="ridc-card-author"
        :name="displayName"
        :title="post.persona?.title"
        :avatar-url="post.persona?.avatarUrl"
      />
    </div>

    <!-- 没有封面时（类型带），作者行不能叠上去：76px 的带子放不下「头像 + 两行文字」，
         叠起来会跟带子里的 MUSIC./TEXT. 标记打架。这里改成正常流式排列。 -->
    <ChannelAuthorBadge
      v-if="!cover"
      class="ridc-author--inline"
      :name="displayName"
      :avatar-url="post.persona?.avatarUrl"
      :show-title="false"
    />

    <!-- 正文 -->
    <div class="ridc-body">
      <p ref="bodyEl" :class="{ 'ridc-body__clamp': !expanded }">{{ post.content }}</p>
      <button v-if="clampable || expanded" class="ridc-body__more" @click="toggleExpand">
        {{ expanded ? '收起' : '展开全文' }}
      </button>
    </div>

    <!-- 音乐卡 -->
    <button
      v-if="post.track"
      class="ridc-music"
      :class="{ 'is-playing': isPlayingThis }"
      :aria-label="`${isPlayingThis ? '暂停' : '播放'} ${post.track.title}`"
      @click="onPlay"
    >
      <span class="ridc-music__disc">
        <AppIcon :name="isPlayingThis ? 'pause' : 'music'" :size="15" />
      </span>
      <span class="ridc-music__meta">
        <span class="ridc-music__title">♪ {{ post.track.title }}</span>
        <span class="ridc-music__artist">
          {{ post.track.artist || '未知艺术家' }}
          <template v-if="post.track.sourceName"> · {{ post.track.sourceName }}</template>
        </span>
      </span>
      <span v-if="isPlayingThis" class="ridc-music__time">{{ formatClock(player.currentTime) }}</span>
      <span class="ridc-music__bars" aria-hidden="true"><i /><i /><i /><i /></span>
    </button>

    <!-- 点赞 -->
    <div class="ridc-actions">
      <button
        class="ridc-like"
        :class="{ 'is-bump': bump }"
        :aria-pressed="post.liked"
        :aria-label="`点赞（当前 ${post.likeCount}）`"
        @click="onLike"
      >
        <span class="ridc-like__mark">+</span>
        <span class="ridc-like__label">{{ post.likeCount }}</span>
      </button>
      <span class="ridc-actions__time">{{ timeText }}</span>
    </div>
  </article>
</template>
