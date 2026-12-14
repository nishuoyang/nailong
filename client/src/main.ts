import { createApp } from 'vue'
import { createPinia } from 'pinia'
import { QueryClient, VueQueryPlugin } from '@tanstack/vue-query'
import App from './App.vue'
import router from './router'
import { reveal } from './directives/reveal'
import './style.css'
// 频道样式是全局的：悬浮播放条挂在 AppLayout，频道壳与隔离样式都放在这里。
import './styles/channel-redesign.css'

// Element Plus is auto-imported per component (see vite.config.ts). Do not
// app.use(ElementPlus) here: it would pull the full 877 KB bundle into the shell.
const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 60_000,
      refetchOnWindowFocus: false,
      retry: 1,
    },
  },
})

const app = createApp(App)
app.directive('reveal', reveal)

app.use(createPinia())
app.use(router)
app.use(VueQueryPlugin, { queryClient })

app.mount('#app')
