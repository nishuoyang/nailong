import { defineStore } from 'pinia'
import { ref } from 'vue'
import { fetchChannelStatus } from '@/api/channel'
import { useAuthStore } from '@/stores/auth'

/**
 * 频道小红点的全局状态。
 *
 * 为什么单独一个 store：未读数要驱动两处 UI —— 顶部导航的圆点、频道页头部的「N 条新动态」。
 * 若各自 request 一次，会出现「导航还亮着红点、进了页面却是 0」的不一致。
 * 这里只做一件事：一个数字 + 一个刷新函数，进频道时由页面把它清零。
 */
export const useChannelUnread = defineStore('channelUnread', () => {
  const count = ref(0)
  const loaded = ref(false)

  async function refresh() {
    const auth = useAuthStore()
    // 游客没有已读水位，服务端按「最近 24 小时」算，但站内没有持久化意义 → 不显示红点
    if (!auth.isLoggedIn) {
      count.value = 0
      loaded.value = true
      return
    }
    try {
      const status = await fetchChannelStatus()
      count.value = status.unreadCount
    } catch {
      count.value = 0
    } finally {
      loaded.value = true
    }
  }

  function clear() {
    count.value = 0
  }

  return { count, loaded, refresh, clear }
})
