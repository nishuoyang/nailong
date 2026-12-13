<script setup lang="ts">
import { computed } from 'vue'
import { avatarHue } from '@/utils/avatar'

/**
 * 动态卡上的「谁发的」：色块头像 + 代号 +（可选）副标题。
 *
 * 抽成组件的原因：同一个信息块有两种摆法 ——
 *   有封面时叠在封面左上（蓝本的做法），没有封面时跟在类型带下面正常排列。
 * 两处各写一遍会让色相算法与字号在不同位置慢慢走偏（这正是 AGENTS.md 里
 * 「头像色相只能有一处实现」那条约定要防的事）。
 */
const props = withDefaults(
  defineProps<{
    name: string
    title?: string | null
    avatarUrl?: string | null
    /** 头像尺寸：卡片 32px，侧栏 28px */
    size?: number
    /** 是否显示副标题（类型带上放不下两行） */
    showTitle?: boolean
  }>(),
  { title: null, avatarUrl: null, size: 32, showTitle: true },
)

const hue = computed(() => avatarHue(props.name))
const initial = computed(() => props.name.slice(0, 1))
const style = computed(() => ({
  width: `${props.size}px`,
  height: `${props.size}px`,
  fontSize: `${Math.max(11, Math.round(props.size * 0.4))}px`,
  background: props.avatarUrl
    ? '#dceceb'
    : `linear-gradient(140deg, hsl(${hue.value} 46% 52%), hsl(${(hue.value + 34) % 360} 44% 40%))`,
}))
</script>

<template>
  <span class="ridc-author">
    <span class="ridc-avatar" :style="style">
      <img v-if="avatarUrl" :src="avatarUrl" :alt="name" loading="lazy" />
      <template v-else>{{ initial }}</template>
    </span>
    <span class="ridc-author__name">
      {{ name }}
      <span v-if="showTitle && title" class="ridc-author__title">{{ title }}</span>
    </span>
  </span>
</template>
