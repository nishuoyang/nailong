import { defineStore } from 'pinia'
import { computed, ref } from 'vue'
import type { ChannelTrack } from '@/api/channel'

/**
 * 频道播放器：一个 Pinia store + 一个**常驻**的原生 <audio> 实例。
 *
 * 为什么用单例而不是在组件里放 <audio>：
 *   组件会随路由销毁重建，`<audio>` 一旦被卸载，播放立刻中断（而且 currentTime 归零）。
 *   把 audio 建在 store 里（JS 对象，不挂在 DOM 上），页面怎么切都不影响它 ——
 *   这就是「切页不中断」的全部秘密，不需要任何播放器库。
 *
 * 为什么不用 howler.js：
 *   这里只需要 play/pause/seek/volume/进度。原生 Audio 全能做，
 *   而多一个库就多一份体积与一次版本升级风险（项目前端依赖一直很轻）。
 *
 * 浏览器自动播放策略：Audio 在没有用户手势时 play() 会被拒绝。
 * 所以这里**从不自动播放**——`restore()` 只恢复队列与进度，真正发声必须等一次点击。
 * `unlocked` 记录「用户在本站发过声」，用于给按钮加提示，不用于绕过策略。
 */

const LS_KEY = 'channel-player-v1'

export interface PlayerTrack extends ChannelTrack {
  /** 挂在动态上的 id，用于「哪张卡正在播」的高亮 */
  postId?: string
}

interface PersistedState {
  queue: PlayerTrack[]
  index: number
  position: number
  volume: number
  unlocked: boolean
}

function loadPersisted(): PersistedState {
  try {
    const raw = localStorage.getItem(LS_KEY)
    if (!raw) throw new Error('empty')
    const parsed = JSON.parse(raw) as PersistedState
    return {
      queue: Array.isArray(parsed.queue) ? parsed.queue.filter((t) => t?.audioUrl) : [],
      index: Number.isFinite(parsed.index) ? parsed.index : 0,
      position: Number.isFinite(parsed.position) ? parsed.position : 0,
      volume: typeof parsed.volume === 'number' ? parsed.volume : 0.85,
      unlocked: !!parsed.unlocked,
    }
  } catch {
    return { queue: [], index: 0, position: 0, volume: 0.85, unlocked: false }
  }
}

export const useChannelPlayer = defineStore('channelPlayer', () => {
  const persisted = loadPersisted()

  const queue = ref<PlayerTrack[]>(persisted.queue)
  const index = ref(Math.min(persisted.index, Math.max(persisted.queue.length - 1, 0)))
  const playing = ref(false)
  const currentTime = ref(0)
  const duration = ref(0)
  const volume = ref(persisted.volume)
  const unlocked = ref(persisted.unlocked)
  const loading = ref(false)
  const error = ref<string | null>(null)

  let audio: HTMLAudioElement | null = null
  let restorePosition = persisted.position

  const current = computed<PlayerTrack | null>(() => queue.value[index.value] ?? null)
  const progress = computed(() => {
    const total = duration.value || current.value?.duration || 0
    if (!total) return 0
    return Math.min(100, Math.max(0, (currentTime.value / total) * 100))
  })

  function persist() {
    try {
      const payload: PersistedState = {
        queue: queue.value,
        index: index.value,
        // 播放中不写时间：刷新后从上次「看到的」位置继续，但精确到秒没有必要
        position: currentTime.value,
        volume: volume.value,
        unlocked: unlocked.value,
      }
      localStorage.setItem(LS_KEY, JSON.stringify(payload))
    } catch {
      // 隐私模式下 localStorage 可能抛异常：播放功能不受影响，静默即可
    }
  }

  /** 惰性创建 audio，并只挂一次事件监听（重复挂会导致 timeupdate 被多次处理） */
  function ensureAudio(): HTMLAudioElement {
    if (audio) return audio
    const el = new Audio()
    el.preload = 'metadata'
    el.volume = volume.value
    audio = el

    el.addEventListener('loadedmetadata', () => {
      duration.value = Number.isFinite(el.duration) ? el.duration : 0
      // 恢复上次进度：只在「刚换源」这一次做，之后交给用户
      if (restorePosition > 0 && restorePosition < (el.duration || 0) - 1) {
        el.currentTime = restorePosition
      }
      restorePosition = 0
    })
    el.addEventListener('timeupdate', () => {
      currentTime.value = el.currentTime
    })
    el.addEventListener('play', () => {
      playing.value = true
      unlocked.value = true
      error.value = null
      persist()
    })
    el.addEventListener('pause', () => {
      playing.value = false
      persist()
    })
    el.addEventListener('ended', () => {
      // 队列里还有下一首就顺延，否则停在最后一首
      if (index.value < queue.value.length - 1) next()
      else {
        playing.value = false
        currentTime.value = 0
        persist()
      }
    })
    el.addEventListener('error', () => {
      const code = el.error?.code
      // 1=ABORTED 2=NETWORK 3=DECODE 4=SRC_NOT_SUPPORTED
      error.value =
        code === 4 ? '这首曲子的格式浏览器不支持' : code === 2 ? '音频加载失败，请稍后重试' : '播放出错'
      playing.value = false
      loading.value = false
    })
    el.addEventListener('waiting', () => {
      loading.value = true
    })
    el.addEventListener('canplay', () => {
      loading.value = false
    })
    return el
  }

  function loadCurrent(autoplay: boolean, position?: number) {
    if (!current.value) return
    const el = ensureAudio()
    // 只有换源才赋值 src：反复赋同一个 src 会触发一次重新加载，进度会跳
    if (!el.src.endsWith(current.value.audioUrl)) {
      el.src = current.value.audioUrl
      restorePosition = position ?? 0
    }
    currentTime.value = position ?? el.currentTime ?? 0
    if (autoplay) void play()
  }

  async function play() {
    if (!current.value) return
    const el = ensureAudio()
    if (!el.src) el.src = current.value.audioUrl
    try {
      await el.play()
      playing.value = true
    } catch (err) {
      // 自动播放被拦（NotAllowedError）不算异常状态：等用户再点一次即可
      const name = (err as DOMException)?.name
      if (name !== 'NotAllowedError') {
        error.value = '播放失败，请再点一次'
      }
      playing.value = false
    }
  }

  function pause() {
    audio?.pause()
    playing.value = false
  }

  function toggle() {
    if (!current.value) return
    if (playing.value) pause()
    else void play()
  }

  /** 点动态卡上的音乐卡：同一首 → 暂停/继续；不同首 → 换源并播 */
  function playTrack(track: PlayerTrack) {
    if (current.value?.id === track.id) {
      toggle()
      return
    }
    const existing = queue.value.findIndex((t) => t.id === track.id)
    if (existing >= 0) {
      index.value = existing
    } else {
      queue.value = [...queue.value, track]
      index.value = queue.value.length - 1
    }
    currentTime.value = 0
    duration.value = track.duration ?? 0
    const el = ensureAudio()
    el.src = track.audioUrl
    restorePosition = 0
    void play()
    persist()
  }

  function next() {
    if (index.value >= queue.value.length - 1) return
    index.value += 1
    currentTime.value = 0
    loadCurrent(true)
    persist()
  }

  function prev() {
    // 播到 3 秒以后按上一首，先回到本首开头（和主流播放器一致）
    if (currentTime.value > 3) {
      seek(0)
      return
    }
    if (index.value <= 0) return
    index.value -= 1
    currentTime.value = 0
    loadCurrent(true)
    persist()
  }

  function seek(seconds: number) {
    const el = ensureAudio()
    const total = duration.value || current.value?.duration || 0
    const target = Math.max(0, Math.min(seconds, total || seconds))
    el.currentTime = target
    currentTime.value = target
    persist()
  }

  function seekRatio(ratio: number) {
    const total = duration.value || current.value?.duration || 0
    if (total) seek(total * Math.max(0, Math.min(1, ratio)))
  }

  function setVolume(value: number) {
    const next = Math.max(0, Math.min(1, value))
    volume.value = next
    if (audio) audio.volume = next
    persist()
  }

  function clearQueue() {
    pause()
    queue.value = []
    index.value = 0
    currentTime.value = 0
    duration.value = 0
    if (audio) {
      audio.removeAttribute('src')
      audio.load()
    }
    persist()
  }

  /** 刷新后恢复：只恢复队列与进度，不自动发声（浏览器策略 + 尊重用户） */
  function restore() {
    if (queue.value.length === 0) return
    const el = ensureAudio()
    const track = current.value
    if (!track) return
    el.src = track.audioUrl
    restorePosition = persisted.position
    duration.value = track.duration ?? 0
    currentTime.value = persisted.position
  }

  return {
    queue,
    index,
    playing,
    currentTime,
    duration,
    volume,
    unlocked,
    loading,
    error,
    current,
    progress,
    play,
    pause,
    toggle,
    playTrack,
    next,
    prev,
    seek,
    seekRatio,
    setVolume,
    clearQueue,
    restore,
  }
})

/** 秒 → m:ss */
export function formatClock(seconds: number | null | undefined): string {
  if (!seconds || !Number.isFinite(seconds) || seconds < 0) return '0:00'
  const total = Math.floor(seconds)
  const m = Math.floor(total / 60)
  const s = total % 60
  return `${m}:${String(s).padStart(2, '0')}`
}
