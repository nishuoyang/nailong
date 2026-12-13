<script setup lang="ts">
import { onMounted, ref } from 'vue'
import { RouterLink } from 'vue-router'
import AppIcon from '@/components/ui/AppIcon.vue'
import { fetchChannelCredits, type ChannelCredits } from '@/api/channel'

/**
 * 来源致谢 / 免责声明 / 撤下通道。
 *
 * 这一页不是「装饰性的法律页」：方案的决策 4 要求二创图片只做外链引用，
 * 而外链引用的合法性建立在「出处可查、权利人可联系」之上。
 * 所以这里逐条列出每张配图的画师/平台/原页，以及每首曲目的来源与授权状态。
 */
const credits = ref<ChannelCredits | null>(null)
const loading = ref(true)
const CONTACT = 'nishuoyang2023@163.com'

const LICENSE_LABEL: Record<string, string> = {
  linked: '仅外链引用（未获授权）',
  cc: 'CC 授权',
  permitted: '已获授权',
}

const PLATFORM_LABEL: Record<string, string> = {
  bwiki: 'BWIKI 明日方舟 Wiki',
  pixiv: 'Pixiv',
  lofter: 'LOFTER',
  weibo: '微博',
  bilibili: '哔哩哔哩',
  original: '原创',
}

onMounted(async () => {
  try {
    credits.value = await fetchChannelCredits()
  } catch {
    credits.value = { tracks: [], images: [] }
  } finally {
    loading.value = false
  }
})
</script>

<template>
  <div class="ridc">
    <div class="ridc-scene" aria-hidden="true">
      <div class="ridc-grid" />
      <div class="ridc-orbit" />
    </div>

    <header class="ridc-head">
      <p class="ridc-head__kicker">Credits · Disclaimer</p>
      <h1 class="ridc-head__title">来源与<span>致谢</span></h1>
      <p class="ridc-head__en">/ Every asset has an owner. // 48h takedown</p>
      <div class="ridc-head__meta">
        <RouterLink to="/channel" class="underline underline-offset-2">← 回到动态频道</RouterLink>
      </div>
    </header>

    <div class="mx-auto w-full max-w-[900px] space-y-4">
      <section class="ridc-widget">
        <h2 class="ridc-widget__title"><i />非官方声明</h2>
        <div class="space-y-2 text-[13px] leading-relaxed ridc-t-body">
          <p>
            本站是个人运营、非商业的同人项目。「罗德岛动态频道」是对《明日方舟》游戏内同名功能的
            <b>形态复刻</b>，与鹰角网络（Hypergryph）、Yostar 及其关联公司
            <b>没有任何隶属、合作或授权关系</b>。
          </p>
          <p>
            页面中的干员名称、角色形象、组织设定、音乐作品，版权均归原权利人所有。
            本站不使用这些内容主张任何权利，也不通过它们获取任何收入：没有广告、没有打赏、
            没有付费内容、没有会员。
          </p>
          <p>
            频道内的文字动态由管理员撰写或经管理员审核后发布（含 AI 辅助生成的草稿，
            一律先进入待审队列，人工通过后才公开）。
          </p>
        </div>
      </section>

      <section class="ridc-widget">
        <h2 class="ridc-widget__title"><i />配图来源</h2>
        <p class="mb-3 text-[12px] leading-relaxed ridc-t-muted">
          频道配图一律<b>外链引用</b>，不下载、不转存、不裁剪水印。每张图都记录了画师、平台与原页地址。
          当前共 {{ credits?.images.length ?? 0 }} 张。
        </p>
        <div v-if="loading" class="text-[12px] ridc-t-faint">加载中…</div>
        <div v-else-if="(credits?.images.length ?? 0) === 0" class="text-[12px] ridc-t-faint">
          暂无外链配图。
        </div>
        <ul v-else class="m-0 list-none space-y-2 p-0">
          <li
            v-for="img in credits?.images"
            :key="img.id"
            class="flex items-start gap-3 rounded-lg border border-[#e3efed] ridc-surface p-2"
          >
            <img :src="img.url" :alt="img.caption || '配图缩略'" class="h-14 w-14 flex-none rounded bg-[#eef6f5] object-contain" loading="lazy" />
            <div class="min-w-0 text-[12px] leading-relaxed">
              <p class="m-0 ridc-t-strong">
                {{ img.caption || '（未命名配图）' }}
                <span class="ridc-t-faint">· {{ img.persona || '未知角色' }} 的动态</span>
              </p>
              <p class="m-0 ridc-t-muted">
                画师：{{ img.artist || '未标注' }} ·
                平台：{{ PLATFORM_LABEL[img.platform || ''] || img.platform || '未标注' }} ·
                {{ LICENSE_LABEL[img.license || ''] || img.license || '未标注' }}
              </p>
              <p class="m-0">
                <a
                  v-if="img.sourceUrl"
                  :href="img.sourceUrl"
                  target="_blank"
                  rel="noopener noreferrer nofollow"
                  class="ridc-t-link underline underline-offset-2"
                >
                  原页 ↗
                </a>
                <RouterLink :to="`/channel#${img.postId}`" class="ml-2 ridc-t-link underline underline-offset-2">
                  查看动态
                </RouterLink>
              </p>
            </div>
          </li>
        </ul>
      </section>

      <section class="ridc-widget">
        <h2 class="ridc-widget__title"><i />音乐来源</h2>
        <p class="mb-3 text-[12px] leading-relaxed ridc-t-muted">
          曲目的音频文件存放在本站自建的对象存储里，由管理员上传并人工审核后提供
          <b>在线试听</b>（不提供下载按钮）。每首曲子都记录了来源与出处。
        </p>
        <div v-if="(credits?.tracks.length ?? 0) === 0" class="text-[12px] ridc-t-faint">
          暂无通过审核的曲目。
        </div>
        <ul v-else class="m-0 list-none divide-y divide-[#e3efed] p-0">
          <li v-for="track in credits?.tracks" :key="track.id" class="flex flex-wrap items-baseline gap-x-2 py-2 text-[12px]">
            <span class="font-semibold ridc-t-strong">♪ {{ track.title }}</span>
            <span class="ridc-t-faint">{{ track.artist || '未知艺术家' }}</span>
            <span v-if="track.sourceName" class="ridc-t-muted">· 来源：{{ track.sourceName }}</span>
            <a
              v-if="track.sourceUrl"
              :href="track.sourceUrl"
              target="_blank"
              rel="noopener noreferrer nofollow"
              class="ridc-t-link underline underline-offset-2"
            >
              出处 ↗
            </a>
          </li>
        </ul>
      </section>

      <section class="ridc-widget">
        <h2 class="ridc-widget__title"><i />撤下通道（48 小时）</h2>
        <div class="space-y-2 text-[13px] leading-relaxed ridc-t-body">
          <p>
            如果您是上述任何素材的权利人或其授权代表，认为本站的使用超出了合理范围，
            请通过邮件联系我们：
            <a :href="`mailto:${CONTACT}?subject=${encodeURIComponent('[撤下请求] 罗德岛动态频道')}`" class="font-semibold ridc-t-link underline underline-offset-2">
              {{ CONTACT }}
            </a>
          </p>
          <p>
            请在邮件中说明：① 涉及的具体内容（链接或截图）；② 您的权利依据。
            我们承诺在收到有效通知后 <b>48 小时内</b>下架相关内容，无需您承担任何费用。
          </p>
          <p class="ridc-t-muted">
            这套流程同时适用于：配图、文字动态、曲目音频。音频一旦下架，
            对应的音乐卡会立即消失，不会留下无法播放的残留。
          </p>
        </div>
      </section>

      <div class="flex items-center justify-between rounded-xl bg-white/60 px-4 py-3 text-[11px] ridc-t-muted">
        <span class="inline-flex items-center gap-1.5"><AppIcon name="shield" :size="13" /> 非商业 · 非官方 · 可撤下</span>
        <RouterLink to="/channel" class="ridc-t-link underline underline-offset-2">返回频道</RouterLink>
      </div>
    </div>
  </div>
</template>
