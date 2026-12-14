<script setup lang="ts">
import { computed } from 'vue'
import { avatarHue } from '@/utils/avatar'

/**
 * Channel identity row.
 *
 * The game uses two visual layers on a card: the persona/source identity sits
 * over the media, while the channel author sits in a quiet byline at the bottom.
 * Keeping both in one component makes avatar size, fallback color and portrait
 * cropping consistent across all card types.
 */
const props = withDefaults(
  defineProps<{
    name: string
    title?: string | null
    avatarUrl?: string | null
    size?: number
    showTitle?: boolean
    tone?: 'overlay' | 'byline' | 'inline'
  }>(),
  { title: null, avatarUrl: null, size: 34, showTitle: false, tone: 'inline' },
)

const hue = computed(() => avatarHue(props.name))
const initial = computed(() => props.name.slice(0, 1))
const portrait = computed(() => /Pack_|800px-Pack/i.test(props.avatarUrl ?? ''))
const avatarStyle = computed(() => ({
  width: `${props.size}px`,
  height: `${props.size}px`,
  fontSize: `${Math.max(11, Math.round(props.size * 0.4))}px`,
  background: props.avatarUrl
    ? '#d8edef'
    : `linear-gradient(140deg, hsl(${hue.value} 55% 52%), hsl(${(hue.value + 34) % 360} 48% 38%))`,
}))
</script>

<template>
  <span class="ak-author" :class="`ak-author--${tone}`">
    <span class="ak-avatar" :class="{ 'ak-avatar--portrait': portrait }" :style="avatarStyle">
      <img v-if="avatarUrl" :src="avatarUrl" :alt="name" loading="lazy" />
      <template v-else>{{ initial }}</template>
    </span>
    <span class="ak-author__copy">
      <span class="ak-author__name">{{ name }}</span>
      <span v-if="showTitle && title" class="ak-author__title">{{ title }}</span>
    </span>
  </span>
</template>
