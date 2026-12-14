<script setup lang="ts">
import { onMounted, ref } from 'vue'
import { RouterLink } from 'vue-router'
import AppIcon from '@/components/ui/AppIcon.vue'
import { fetchChannelCredits, type ChannelCredits } from '@/api/channel'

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
  <div class="ak-channel ak-credits-page">
    <div class="ak-scene" aria-hidden="true">
      <div class="ak-scene__grid" />
      <div class="ak-scene__stars">✳ ✳ ✳ ✳ ✳ ✳</div>
      <div class="ak-scene__outline">RHODES ISLAND COMMUNICATION CHANNEL</div>
      <div class="ak-scene__orbit" />
    </div>

    <header class="ak-topbar">
      <RouterLink to="/channel" class="ak-topbar__back" aria-label="返回动态频道">
        <AppIcon name="arrow-left" :size="38" :stroke-width="2.2" />
      </RouterLink>
      <span class="ak-topbar__mark" aria-hidden="true"><i /><b /></span>
      <span class="ak-topbar__slash" aria-hidden="true">-/</span>
      <span class="ak-topbar__copy">
        <span>Rhodes Island</span>
        <strong>Sources & Credits.</strong>
      </span>
    </header>

    <main class="ak-credits-stage">
      <section class="ak-credits-card ak-credits-card--intro">
        <span class="ak-credits-card__kicker">Disclaimer</span>
        <h1>来源与致谢</h1>
        <p>
          本站是个人运营、非商业的同人项目。「罗德岛动态频道」是对《明日方舟》游戏内同名功能的形态复刻，
          与鹰角网络、Yostar 及其关联公司没有任何隶属、合作或授权关系。
        </p>
        <p>
          干员名称、角色形象、组织设定与音乐作品，版权均归原权利人所有。本站不通过相关内容获取收入，
          不设广告、打赏、会员或付费内容。
        </p>
      </section>

      <section class="ak-credits-card">
        <header class="ak-credits-card__head">
          <h2>配图来源</h2>
          <span>{{ credits?.images.length ?? 0 }} 张</span>
        </header>
        <p>
          动态配图以外链方式引用，不裁剪水印；每张图保留画师、平台、原页面和授权状态。
          如需核对单张图片，可直接打开原页面。
        </p>
        <div v-if="loading" class="ak-credits-empty">读取中...</div>
        <div v-else-if="(credits?.images.length ?? 0) === 0" class="ak-credits-empty">暂无外链配图。</div>
        <ul v-else class="ak-credits-list">
          <li v-for="image in credits?.images" :key="image.id">
            <img :src="image.url" :alt="image.caption || '配图缩略图'" loading="lazy" />
            <div>
              <b>{{ image.caption || '未命名配图' }}</b>
              <span>
                {{ image.persona || '未知角色' }} · {{ image.artist || '未标注作者' }} ·
                {{ PLATFORM_LABEL[image.platform || ''] || image.platform || '未知平台' }} ·
                {{ LICENSE_LABEL[image.license || ''] || image.license || '未标注授权' }}
              </span>
              <p>
                <a v-if="image.sourceUrl" :href="image.sourceUrl" target="_blank" rel="noopener noreferrer nofollow">原页面</a>
                <RouterLink :to="`/channel#${image.postId}`">查看动态</RouterLink>
              </p>
            </div>
          </li>
        </ul>
      </section>

      <section class="ak-credits-card">
        <header class="ak-credits-card__head">
          <h2>角色头像</h2>
          <span>真实角色图像</span>
        </header>
        <p>
          频道使用的干员头像与频道图标为真实角色图像，取自 BWIKI 罗德岛动态频道页面及社区图像镜像
          <a href="https://github.com/Aceship/Arknight-Images" target="_blank" rel="noopener noreferrer">
            Aceship/Arknight-Images
          </a>
          ，仅用于非商业同人展示。没有可靠头像来源的角色继续使用首字图形回退，不以错误角色图代替。
        </p>
      </section>

      <section class="ak-credits-card">
        <header class="ak-credits-card__head">
          <h2>音乐来源</h2>
          <span>{{ credits?.tracks.length ?? 0 }} 首</span>
        </header>
        <p>音频由管理员上传并人工核对来源后通过审核，播放器仅提供在线试听，不提供下载入口。</p>
        <div v-if="(credits?.tracks.length ?? 0) === 0" class="ak-credits-empty">暂无通过审核的曲目。</div>
        <ul v-else class="ak-credits-tracks">
          <li v-for="track in credits?.tracks" :key="track.id">
            <b>{{ track.title }}</b>
            <span>{{ track.artist || '未知艺术家' }}</span>
            <em v-if="track.sourceName">来源：{{ track.sourceName }}</em>
            <a v-if="track.sourceUrl" :href="track.sourceUrl" target="_blank" rel="noopener noreferrer nofollow">出处</a>
          </li>
        </ul>
      </section>

      <section class="ak-credits-card ak-credits-card--contact">
        <header class="ak-credits-card__head">
          <h2>撤下通道</h2>
          <span>48 小时响应</span>
        </header>
        <p>
          如您是上述素材的权利人或授权代表并认为使用超出合理范围，请发送具体内容链接和权利依据至
          <a :href="`mailto:${CONTACT}?subject=${encodeURIComponent('[撤下请求] 罗德岛动态频道')}`">{{ CONTACT }}</a>。
          收到有效通知后，我们会在 48 小时内完成下架。
        </p>
      </section>
    </main>
  </div>
</template>
