<script setup lang="ts">
import { computed, nextTick, onMounted, ref, watch } from 'vue'
import AppIcon from '@/components/ui/AppIcon.vue'
import ChannelAuthorBadge from '@/components/channel/ChannelAuthorBadge.vue'
import { useChannelPlayer } from '@/stores/channelPlayer'
import type { ChannelPost } from '@/api/channel'

const props = defineProps<{ post: ChannelPost }>()
const emit = defineEmits<{
  (e: 'like', id: string): void
  (e: 'media-load'): void
}>()

const player = useChannelPlayer()
const expanded = ref(false)
const bump = ref(false)
const bodyEl = ref<HTMLElement | null>(null)
const clampable = ref(false)

const kind = computed<'Pic.' | 'Text.' | 'Music.'>(() => {
  if (props.post.track) return 'Music.'
  if (props.post.images.length > 0) return 'Pic.'
  return 'Text.'
})

const images = computed(() => props.post.images.slice(0, 4))
const isSingleArt = computed(
  () =>
    images.value.length === 1 &&
    /Pack_|立绘/i.test(`${images.value[0]?.caption ?? ''} ${images.value[0]?.url ?? ''}`),
)
const galleryClass = computed(() => {
  if (images.value.length <= 1) return 'ak-card__gallery--single'
  return `ak-card__gallery--grid ak-card__gallery--${Math.min(images.value.length, 4)}`
})
const firstImage = computed(() => images.value[0] ?? null)
const displayName = computed(() => props.post.displayName)
const authorName = computed(() =>
  props.post.author.username === 'rhodes_channel' ? 'Dr.初梦' : props.post.author.username,
)
const track = computed(() => props.post.track)
const isCurrent = computed(() => !!track.value && player.current?.id === track.value.id)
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

function measureClamp() {
  const el = bodyEl.value
  if (!el || expanded.value) return
  clampable.value = el.scrollHeight - el.clientHeight > 4
}

function onMediaLoad() {
  emit('media-load')
}

function toggleExpand() {
  expanded.value = !expanded.value
  if (!expanded.value) void nextTick(measureClamp)
}

function onLike(event: MouseEvent) {
  event.stopPropagation()
  bump.value = true
  window.setTimeout(() => (bump.value = false), 340)
  emit('like', props.post.id)
}

function onPlay() {
  const currentTrack = props.post.track
  if (!currentTrack) return
  player.playTrack({ ...currentTrack, postId: props.post.id })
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
</script>

<template>
  <article
    :id="post.id"
    class="ak-card"
    :class="[`ak-card--${kind.replace('.', '').toLowerCase()}`, { 'ak-card--multi': images.length > 1 }]"
    :data-image-count="post.images.length"
  >
    <div class="ak-card__label-row">
      <span class="ak-card__label">{{ kind }}</span>
      <span class="ak-card__time">{{ timeText }}</span>
    </div>

    <template v-if="kind === 'Pic.'">
      <div class="ak-card__media" :class="{ 'ak-card__media--art': isSingleArt }">
        <div class="ak-card__gallery" :class="galleryClass">
          <img
            v-for="(image, index) in images"
            :key="image.id"
            :src="image.url"
            :alt="image.caption || `${displayName} 的动态配图 ${index + 1}`"
            :loading="index === 0 ? 'eager' : 'lazy'"
            decoding="async"
            @load="onMediaLoad"
            @error="onMediaLoad"
          />
        </div>
        <ChannelAuthorBadge
          v-if="post.persona"
          class="ak-card__media-author"
          tone="overlay"
          :size="46"
          :name="displayName"
          :avatar-url="post.persona.avatarUrl"
        />
        <div class="ak-card__media-shade" aria-hidden="true" />
        <a
          v-if="firstImage?.sourceUrl"
          class="ak-card__credit"
          :href="firstImage.sourceUrl"
          target="_blank"
          rel="noopener noreferrer nofollow"
          :title="`出处：${firstImage.artist || '原页面'} · ${firstImage.sourceUrl}`"
          :aria-label="`查看配图出处：${firstImage.artist || firstImage.sourceUrl}`"
        >
          <AppIcon name="external" :size="13" />
        </a>
      </div>

      <div class="ak-card__copy">
        <p ref="bodyEl" class="ak-card__body" :class="{ 'ak-card__body--clamp': !expanded }">
          {{ post.content }}
        </p>
        <button v-if="clampable || expanded" class="ak-card__more" @click="toggleExpand">
          {{ expanded ? '收起' : '展开全文' }}
        </button>
      </div>
    </template>

    <template v-else-if="kind === 'Text.'">
      <div class="ak-card__banner">
        <div class="ak-card__banner-grid" aria-hidden="true" />
        <span class="ak-card__banner-wordmark" aria-hidden="true">RHODES ISLAND</span>
        <span class="ak-card__banner-orbit" aria-hidden="true" />
        <ChannelAuthorBadge
          v-if="post.persona"
          class="ak-card__media-author"
          tone="overlay"
          :size="46"
          :name="displayName"
          :avatar-url="post.persona.avatarUrl"
        />
      </div>

      <div class="ak-card__copy">
        <p ref="bodyEl" class="ak-card__body" :class="{ 'ak-card__body--clamp': !expanded }">
          {{ post.content }}
        </p>
        <button v-if="clampable || expanded" class="ak-card__more" @click="toggleExpand">
          {{ expanded ? '收起' : '展开全文' }}
        </button>
      </div>
    </template>

    <template v-else>
      <button
        class="ak-card__music-cover"
        :class="{ 'ak-card__music-cover--image': !!track?.coverUrl }"
        :aria-label="`${isPlayingThis ? '暂停' : '播放'} ${track?.title || '曲目'}`"
        @click="onPlay"
      >
        <img v-if="track?.coverUrl" :src="track.coverUrl" :alt="track.title" loading="lazy" @load="onMediaLoad" />
        <span v-else class="ak-card__music-art" aria-hidden="true">
          <i />
          <i />
          <i />
          <i />
        </span>
        <ChannelAuthorBadge
          v-if="post.persona"
          class="ak-card__media-author"
          tone="overlay"
          :size="46"
          :name="displayName"
          :avatar-url="post.persona.avatarUrl"
        />
        <span class="ak-card__music-play" :class="{ 'is-playing': isPlayingThis }">
          <AppIcon :name="isPlayingThis ? 'pause' : 'play'" :size="25" :filled="!isPlayingThis" />
        </span>
      </button>

      <div class="ak-card__music-meta">
        <b>{{ track?.title }}</b>
        <span>{{ track?.artist || 'Monster Siren Records' }}</span>
      </div>
    </template>

    <div class="ak-card__footer">
      <ChannelAuthorBadge
        tone="byline"
        :size="30"
        :name="authorName"
        :avatar-url="post.author.avatarUrl"
      />
      <button
        class="ak-like"
        :class="{ 'ak-like--bump': bump }"
        :aria-pressed="post.liked"
        :aria-label="`点赞（当前 ${post.likeCount}）`"
        @click="onLike"
      >
        <AppIcon name="heart" :size="16" :filled="post.liked" />
        <span>{{ post.likeCount }}</span>
      </button>
    </div>
  </article>
</template>
