<script setup lang="ts">
import { onMounted, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { useAuthStore } from '@/stores/auth'
import { useChannelUnread } from '@/stores/channelUnread'
import { useTheme } from '@/composables/useTheme'
import { useCommandPalette } from '@/composables/useCommandPalette'
import AppIcon from '@/components/ui/AppIcon.vue'
import UiAvatar from '@/components/ui/UiAvatar.vue'
import BrandMark from '@/components/ui/BrandMark.vue'

const route = useRoute()
const router = useRouter()
const authStore = useAuthStore()
const channelUnread = useChannelUnread()
const { isDark, toggleTheme } = useTheme()
const { open: openPalette } = useCommandPalette()

const mobileOpen = ref(false)
const userOpen = ref(false)

// 小红点：登录后拉一次未读数；进 /channel 时由频道页清零（见 stores/channelUnread）
onMounted(() => {
  if (authStore.isLoggedIn) void channelUnread.refresh()
})
watch(
  () => authStore.isLoggedIn,
  (loggedIn) => {
    if (loggedIn) void channelUnread.refresh()
    else channelUnread.clear()
  },
)

// 快捷键提示要跟随平台：Windows/Linux 上写 ⌘K 既不对，⌘ 字形在等宽字体里也容易糊成一团。
const isApple = /Mac|iPhone|iPad|iPod/.test(`${navigator.platform} ${navigator.userAgent}`)
const searchShortcut = isApple ? '⌘ K' : 'Ctrl K'

interface NavItem {
  to: string
  label: string
  exact?: boolean
  spark?: boolean
  whale?: boolean
  /** 频道入口：带未读小红点 */
  channel?: boolean
}

const nav: NavItem[] = [
  { to: '/', label: '发现', exact: true },
  { to: '/featured', label: '精选推荐' },
  { to: '/other', label: '其他推荐' },
  { to: '/channel', label: '动态频道', channel: true },
  { to: '/collections', label: '收藏夹' },
  { to: '/deepsea', label: '大肥鱼', whale: true },
  { to: '/studio', label: '工坊', spark: true },
  { to: '/story', label: '奶蛙史' },
]


watch(
  () => route.fullPath,
  () => {
    mobileOpen.value = false
    userOpen.value = false
  },
)

watch(mobileOpen, (open) => {
  if (typeof document === 'undefined') return
  document.body.style.overflow = open ? 'hidden' : ''
})

function go(path: string) {
  mobileOpen.value = false
  userOpen.value = false
  router.push(path)
}

function logout() {
  authStore.logout()
  userOpen.value = false
  router.push('/')
}
</script>

<template>
  <header class="sticky top-0 z-40 px-3 pt-3 sm:px-5">
    <div class="n-container !px-0">
      <div class="flex h-16 items-center gap-2 rounded-full border border-line/80 bg-surface/88 px-2.5 shadow-[0_10px_30px_-18px_rgba(38,28,16,.35)] backdrop-blur-xl sm:px-3">
        <!-- Brand -->
        <RouterLink to="/" class="group flex shrink-0 items-center gap-2.5 rounded-full pl-1 pr-2 no-underline" aria-label="奶龙宇宙 首页">
          <span class="relative rotate-[-5deg] transition-transform duration-300 group-hover:rotate-[3deg]">
            <BrandMark :size="42" />
            <span class="absolute -right-1 -top-1 h-2.5 w-2.5 rounded-full border border-ink bg-accent" />
          </span>
          <span class="hidden leading-none min-[380px]:block">
            <span class="block font-display text-[21px] tracking-tight text-ink">奶龙宇宙</span>
            <span class="mt-1 block font-mono text-[8px] uppercase tracking-[0.26em] text-muted">Nailong Archive</span>
          </span>
        </RouterLink>

        <!-- Desktop nav -->
        <nav class="ml-2 hidden shrink-0 items-center gap-0.5 lg:flex" aria-label="主导航">
          <RouterLink
            v-for="item in nav"
            :key="item.to"
            v-slot="{ href, navigate, isActive, isExactActive }"
            :to="item.to"
            custom
          >
            <a
              :href="href"
              class="relative shrink-0 whitespace-nowrap rounded-full px-2.5 py-2 text-[13px] font-medium no-underline transition-colors xl:px-3.5"
              :class="
                (item.exact ? isExactActive : isActive)
                  ? item.whale
                    ? 'bg-[#4d6bfe] text-white shadow-[0_4px_14px_-6px_rgba(77,107,254,.8)]'
                    : 'bg-ink text-paper'
                  : item.whale
                    ? 'text-[#2f46c4] hover:bg-[#4d6bfe]/10'
                    : 'text-ink-2 hover:bg-ink/[0.06] hover:text-ink'
              "
              @click="navigate"
            >
              <span class="flex items-center gap-1.5">
                <AppIcon v-if="item.whale" name="fish" :size="14" />
                <AppIcon v-else-if="item.spark" name="sparkles" :size="12" />
                {{ item.label }}
                <span
                  v-if="item.channel && channelUnread.count > 0"
                  class="inline-block h-1.5 w-1.5 rounded-full bg-accent shadow-[0_0_0_3px_rgba(217,85,43,.18)]"
                  :aria-label="`${channelUnread.count} 条未读`"
                />
              </span>
            </a>
          </RouterLink>
        </nav>

        <div class="ml-auto flex shrink-0 items-center gap-1">
          <!-- Search trigger -->
          <button
            class="hidden h-9 items-center gap-2 rounded-full border border-line/80 bg-paper/50 px-3 text-xs text-muted transition-all hover:border-ink hover:text-ink xl:flex"
            :aria-label="`搜索（${searchShortcut}）`"
            @click="openPalette()"
          >
            <AppIcon name="search" :size="14" />
            <span>搜索</span>
            <kbd class="whitespace-nowrap rounded border border-line bg-surface px-1.5 py-0.5 font-mono text-[9px] text-muted">{{ searchShortcut }}</kbd>
          </button>
          <button
            class="grid h-9 w-9 place-items-center rounded-full text-ink-2 transition hover:bg-ink/[0.06] hover:text-ink xl:hidden"
            aria-label="搜索"
            @click="openPalette()"
          >
            <AppIcon name="search" :size="18" />
          </button>

          <!-- Theme -->
          <button
            class="grid h-9 w-9 place-items-center rounded-full text-ink-2 transition hover:bg-ink/[0.06] hover:text-ink"
            :aria-label="isDark ? '切换到白天模式' : '切换到夜间模式'"
            @click="toggleTheme"
          >
            <Transition name="theme-icon" mode="out-in">
              <AppIcon :key="isDark ? 'sun' : 'moon'" :name="isDark ? 'sun' : 'moon'" :size="17" />
            </Transition>
          </button>

          <!-- Upload -->
          <RouterLink
            v-if="authStore.isLoggedIn"
            to="/upload"
            class="n-btn n-btn-primary n-btn-sm ml-1 hidden sm:inline-flex"
          >
            <AppIcon name="plus" :size="14" />
            投稿
          </RouterLink>

          <!-- Logged in -->
          <div v-if="authStore.isLoggedIn" class="relative ml-0.5 hidden sm:block">
            <button
              class="flex items-center gap-1.5 rounded-full p-0.5 pr-1 transition hover:bg-ink/[0.05]"
              :aria-expanded="userOpen"
              aria-label="账户菜单"
              @click="userOpen = !userOpen"
            >
              <UiAvatar :src="authStore.user?.avatarUrl" :name="authStore.user?.username" :size="34" />
              <AppIcon name="chevron-down" :size="13" class="text-muted transition" :class="{ 'rotate-180': userOpen }" />
            </button>

            <div v-if="userOpen" class="fixed inset-0 z-40" @click="userOpen = false" />
            <Transition name="menu">
              <div
                v-if="userOpen"
                class="absolute right-0 top-[calc(100%+14px)] z-50 w-60 overflow-hidden rounded-[22px] border border-line bg-surface p-2 shadow-[0_24px_60px_-24px_rgba(30,22,12,.45)]"
              >
                <div class="flex items-center gap-3 border-b border-line px-3 py-3">
                  <UiAvatar :src="authStore.user?.avatarUrl" :name="authStore.user?.username" :size="40" />
                  <div class="min-w-0">
                    <p class="truncate text-sm font-semibold">{{ authStore.user?.username }}</p>
                    <p class="truncate font-mono text-[10px] text-muted">{{ authStore.user?.email }}</p>
                  </div>
                </div>
                <div class="mt-1 flex flex-col">
                  <button class="menu-item" @click="go('/profile')"><AppIcon name="user" :size="15" />个人主页</button>
                  <button class="menu-item" @click="go('/collections')"><AppIcon name="folder" :size="15" />收藏夹</button>
                  <button class="menu-item" @click="go('/feed')"><AppIcon name="users" :size="15" />关注动态</button>
                  <button v-if="authStore.isAdmin" class="menu-item" @click="go('/admin')">
                    <AppIcon name="layout" :size="15" />管理后台
                  </button>
                  <div class="my-1 h-px bg-line" />
                  <button class="menu-item text-accent" @click="logout"><AppIcon name="logout" :size="15" />退出登录</button>
                </div>
              </div>
            </Transition>
          </div>

          <!-- Guest -->
          <div v-else class="hidden items-center gap-1 sm:flex">
            <RouterLink to="/login" class="n-btn n-btn-ghost n-btn-sm no-underline">登录</RouterLink>
            <RouterLink to="/register" class="n-btn n-btn-outline n-btn-sm no-underline">加入</RouterLink>
          </div>

          <!-- Mobile menu toggle -->
          <button
            class="relative ml-0.5 grid h-10 w-10 place-items-center rounded-full border border-line lg:hidden"
            :aria-expanded="mobileOpen"
            aria-label="打开菜单"
            @click="mobileOpen = !mobileOpen"
          >
            <span class="relative block h-3.5 w-[18px]">
              <span
                class="absolute left-0 h-[1.6px] w-full rounded-full bg-ink transition-all duration-300"
                :class="mobileOpen ? 'top-1.5 rotate-45' : 'top-0'"
              />
              <span
                class="absolute left-0 top-1.5 h-[1.6px] w-full rounded-full bg-ink transition-all duration-300"
                :class="mobileOpen ? 'opacity-0' : 'opacity-100'"
              />
              <span
                class="absolute left-0 h-[1.6px] w-full rounded-full bg-ink transition-all duration-300"
                :class="mobileOpen ? 'top-1.5 -rotate-45' : 'top-3'"
              />
            </span>
          </button>
        </div>
      </div>
    </div>

    <!-- Mobile sheet -->
    <Teleport to="body">
      <Transition name="sheet" :duration="{ enter: 420, leave: 420 }">
        <div v-if="mobileOpen" class="fixed inset-0 z-[80] lg:hidden">
          <div class="n-sheet-scrim absolute inset-0" @click="mobileOpen = false" />
          <div class="absolute inset-x-3 top-3 overflow-hidden rounded-[30px] border border-ink bg-paper shadow-[0_30px_80px_-20px_rgba(20,15,8,.6)]">
            <div class="flex items-center justify-between px-5 pb-3 pt-5">
              <span class="font-mono text-[10px] uppercase tracking-[0.22em] text-muted">Navigate the universe</span>
              <button class="grid h-9 w-9 place-items-center rounded-full border border-line text-ink" aria-label="关闭菜单" @click="mobileOpen = false">
                <AppIcon name="close" :size="17" />
              </button>
            </div>
            <nav class="px-3 pb-3">
              <button
                v-for="(item, index) in nav"
                :key="item.to"
                class="group flex w-full items-center justify-between border-b border-line/70 px-3 py-3.5 text-left transition"
                :style="{ transitionDelay: index * 35 + 'ms' }"
                @click="go(item.to)"
              >
                <span class="flex items-baseline gap-3">
                  <span class="font-mono text-[10px] text-muted">0{{ index + 1 }}</span>
                  <span class="font-display text-[30px] leading-none text-ink">{{ item.label }}</span>
                  <span
                    v-if="item.channel && channelUnread.count > 0"
                    class="mb-1 inline-block h-2 w-2 rounded-full bg-accent"
                  />
                </span>
                <span class="grid h-9 w-9 place-items-center rounded-full border border-line text-ink-2 transition group-hover:border-ink group-hover:bg-ink group-hover:text-paper">
                  <AppIcon name="arrow-up-right" :size="15" />
                </span>
              </button>
            </nav>
            <div class="flex items-center gap-2 px-5 pb-6 pt-2">
              <template v-if="authStore.isLoggedIn">
                <button class="n-btn n-btn-primary flex-1" @click="go('/upload')"><AppIcon name="upload" :size="15" />投稿</button>
                <button class="n-btn n-btn-outline flex-1" @click="go('/profile')">个人主页</button>
              </template>
              <template v-else>
                <button class="n-btn n-btn-primary flex-1" @click="go('/register')">加入奶龙宇宙</button>
                <button class="n-btn n-btn-outline" @click="go('/login')">登录</button>
              </template>
            </div>
          </div>
        </div>
      </Transition>
    </Teleport>
  </header>
</template>

<style scoped>
.menu-item {
  display: flex;
  align-items: center;
  gap: 9px;
  border-radius: 12px;
  padding: 9px 12px;
  font-size: 13px;
  color: var(--ink-2);
  text-align: left;
  transition: background 0.18s ease, color 0.18s ease;
}
.menu-item:hover {
  background: var(--surface-2);
  color: var(--ink);
}
.theme-icon-enter-active,
.theme-icon-leave-active {
  transition: transform 0.25s var(--ease-spring), opacity 0.2s ease;
}
.theme-icon-enter-from {
  transform: rotate(-35deg) scale(0.6);
  opacity: 0;
}
.theme-icon-leave-to {
  transform: rotate(35deg) scale(0.6);
  opacity: 0;
}
.menu-enter-active,
.menu-leave-active {
  transition: all 0.24s var(--ease-out-expo);
}
.menu-enter-from,
.menu-leave-to {
  opacity: 0;
  transform: translateY(-6px) scale(0.98);
}
.sheet-enter-active > div:last-child,
.sheet-leave-active > div:last-child {
  transition: transform 0.4s var(--ease-out-expo);
}
/* 同 UiModal：遮罩层只渐变背景色与 blur 半径，否则 backdrop-filter 会被 opacity 组屏蔽 */
.n-sheet-scrim {
  background-color: rgba(21, 17, 11, 0.45);
  -webkit-backdrop-filter: blur(8px);
  backdrop-filter: blur(8px);
  transition:
    background-color 0.3s var(--ease-out-expo),
    -webkit-backdrop-filter 0.4s cubic-bezier(0.15, 0.5, 0.35, 1),
    backdrop-filter 0.4s cubic-bezier(0.15, 0.5, 0.35, 1);
}
.sheet-enter-from .n-sheet-scrim {
  background-color: rgba(21, 17, 11, 0);
}
.sheet-leave-to .n-sheet-scrim {
  background-color: rgba(21, 17, 11, 0);
  -webkit-backdrop-filter: blur(0);
  backdrop-filter: blur(0);
}
.sheet-enter-from > div:last-child,
.sheet-leave-to > div:last-child {
  transform: translateY(-16px) scale(0.98);
}
</style>