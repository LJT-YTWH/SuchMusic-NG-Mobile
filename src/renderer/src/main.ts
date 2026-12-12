// 平台桥接必须在所有模块之前安装（移动端注入 window.electron 兼容层）
import './platform'
import { isNativeMobile } from './platform'
import './styles/main.css'

if (isNativeMobile) {
  await import('./styles/mobile.css')
  await import('./ui/skins.css')
  document.body.classList.add('is-mobile')
  // 安卓电视 / 遥控器支持：识别电视环境后启用方向键空间导航与焦点框
  const { initTvSupport } = await import('./mobile/tv/remoteControl')
  initTvSupport()
}
import 'mingcute_icon/font/Mingcute.css'

import { createApp } from 'vue'
import App from './App.vue'
import router from './router'
import { createPinia } from 'pinia'

// 创建应用并挂载 Pinia
const app = createApp(App)
const pinia = createPinia()

app.use(pinia).use(router).mount('#app')

// 音频上下文解锁：Android WebView 要求在用户手势内 resume，否则异步加载后的播放会被挂起
if (isNativeMobile) {
  const unlock = (): void => {
    void import('./audio/audio-engine').then(({ webAudioEngine }) => webAudioEngine.unlock())
  }
  document.addEventListener('pointerdown', unlock, { once: true, capture: true })
  document.addEventListener('touchstart', unlock, { once: true, capture: true })
}
