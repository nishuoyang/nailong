<script setup lang="ts">
import { computed, defineAsyncComponent, onBeforeUnmount, onMounted, ref } from 'vue'
import { useRoute } from 'vue-router'
import SiteHeader from './SiteHeader.vue'
import SiteFooter from './SiteFooter.vue'
import MobileDock from './MobileDock.vue'
import CommandPalette from './CommandPalette.vue'
import ToastHost from '@/components/ui/ToastHost.vue'
import ChannelPlayerBar from '@/components/channel/ChannelPlayerBar.vue'
import { useCommandPalette } from '@/composables/useCommandPalette'

const route = useRoute()
const isAdmin = computed(() => route.path.startsWith('/admin'))
const isChannelShell = computed(() => route.meta.channelShell === true)
const FeedbackDialog = defineAsyncComponent(() => import('./FeedbackDialog.vue'))
const showFeedback = ref(false)
const { toggle, isOpen } = useCommandPalette()

function isTypingTarget(target: EventTarget | null) {
  const el = target as HTMLElement | null
  if (!el) return false
  const tag = el.tagName.toLowerCase()
  return tag === 'input' || tag === 'textarea' || tag === 'select' || el.isContentEditable
}

function onKeydown(event: KeyboardEvent) {
  if (isChannelShell.value) return
  if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k') {
    event.preventDefault()
    toggle()
    return
  }
  if (event.key === '/' && !isOpen.value && !isTypingTarget(event.target)) {
    event.preventDefault()
    toggle()
  }
}

onMounted(() => window.addEventListener('keydown', onKeydown))
onBeforeUnmount(() => window.removeEventListener('keydown', onKeydown))
</script>

<template>
  <div
    class="relative flex min-h-dvh flex-col text-ink"
    :class="isChannelShell ? 'bg-[#a6a7a7]' : 'grain bg-paper'"
  >
    <SiteHeader v-if="!isChannelShell" />
    <main class="flex-1" :class="isAdmin || isChannelShell ? '' : 'pb-24 lg:pb-0'">
      <slot />
    </main>
    <SiteFooter v-if="!isAdmin && !isChannelShell" @feedback="showFeedback = true" />
    <MobileDock v-if="!isAdmin && !isChannelShell" />
    <CommandPalette v-if="!isChannelShell" />
    <!-- 频道播放器：挂在 Layout 层，切路由不会卸载 audio，所以「切页不中断」 -->
    <ChannelPlayerBar />
    <FeedbackDialog v-if="showFeedback" v-model="showFeedback" />
    <ToastHost />
  </div>
</template>
