<script setup lang="ts">
import { computed, ref } from 'vue'
import { useRoute } from 'vue-router'
import AppIcon from '@/components/ui/AppIcon.vue'
import { formatClock, useChannelPlayer } from '@/stores/channelPlayer'

/**
 * 悬浮播放条。
 *
 * 挂在 AppLayout 里（而不是频道页里）：这样从 /channel 跳到别的路由时它不会消失，
 * 音频也不会被卸载 —— 「切页不中断」是组件位置决定的，不是靠 keep-alive 硬留。
 */
const player = useChannelPlayer()
const route = useRoute()
const bar = ref<HTMLElement | null>(null)

/**
 * 播放器只在真的发声时出现。
 *
 * 刷新后 store 会恢复队列与进度，但不会自动播放；此时把所有路由都挂上一条
 * 暂停态播放条，会污染频道首屏，甚至盖住后台表单。后台始终保持干净，
 * 离开频道且仍在播放时才显示全站迷你条。
 */
const visible = computed(
  () =>
    !!player.current &&
    player.queue.length > 0 &&
    player.playing &&
    !route.path.startsWith('/admin'),
)

function onSeek(event: MouseEvent) {
  const el = bar.value
  if (!el) return
  const rect = el.getBoundingClientRect()
  const ratio = (event.clientX - rect.left) / rect.width
  player.seekRatio(ratio)
}

const total = computed(() => player.duration || player.current?.duration || 0)
</script>

<template>
  <Transition name="ridc-player">
    <div
      v-if="visible"
      class="ridc-player"
      :class="{ 'is-playing': player.playing, 'is-channel': route.meta.channelShell === true }"
    >
      <button
        class="ridc-player__disc"
        :aria-label="player.playing ? '暂停' : '播放'"
        @click="player.toggle()"
      >
        <AppIcon :name="player.playing ? 'pause' : 'play'" :size="15" />
      </button>

      <div class="ridc-player__meta">
        <b :title="player.current?.title">{{ player.current?.title }}</b>
        <span :title="player.current?.artist ?? ''">
          {{ player.current?.artist || '未知艺术家' }}
        </span>
      </div>

      <span class="ridc-player__time">{{ formatClock(player.currentTime) }}</span>

      <div
        ref="bar"
        class="ridc-player__bar"
        role="slider"
        :aria-valuenow="Math.round(player.progress)"
        aria-valuemin="0"
        aria-valuemax="100"
        :aria-label="`播放进度 ${Math.round(player.progress)}%`"
        tabindex="0"
        @click="onSeek"
        @keydown.left.prevent="player.seek(player.currentTime - 5)"
        @keydown.right.prevent="player.seek(player.currentTime + 5)"
      >
        <div class="ridc-player__rail"><div class="ridc-player__fill" :style="{ width: player.progress + '%' }" /></div>
      </div>

      <span class="ridc-player__time">{{ formatClock(total) }}</span>

      <button class="ridc-player__btn" aria-label="上一首" @click="player.prev()">
        <AppIcon name="skip-back" :size="15" />
      </button>
      <button
        class="ridc-player__btn ridc-player__btn--play"
        :aria-label="player.playing ? '暂停' : '播放'"
        @click="player.toggle()"
      >
        <AppIcon :name="player.playing ? 'pause' : 'play'" :size="16" />
      </button>
      <button
        class="ridc-player__btn"
        aria-label="下一首"
        :disabled="player.index >= player.queue.length - 1"
        @click="player.next()"
      >
        <AppIcon name="skip-forward" :size="15" />
      </button>
      <button class="ridc-player__btn" aria-label="关闭播放器" @click="player.clearQueue()">
        <AppIcon name="close" :size="14" />
      </button>
    </div>
  </Transition>
  <div v-if="visible && player.error" class="sr-only" role="status">{{ player.error }}</div>
</template>

<style scoped>
.ridc-player-enter-active,
.ridc-player-leave-active {
  transition: opacity 0.24s var(--ease-out-expo), transform 0.28s var(--ease-out-expo);
}
.ridc-player-enter-from,
.ridc-player-leave-to {
  opacity: 0;
  transform: translate(-50%, 14px);
}
.ridc-player-leave-active {
  transform: translate(-50%, 14px);
}
</style>
