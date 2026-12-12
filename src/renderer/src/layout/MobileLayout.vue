<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { App } from '@capacitor/app'
import { Capacitor } from '@capacitor/core'
import PlayerBar from '../components/layout/PlayerBar.vue'
import PlayerDock from '../mobile/components/PlayerDock.vue'
import LandscapeDock from '../mobile/components/LandscapeDock.vue'
import { useLandscape } from '../mobile/composables/useLandscape'
import { usePlayerStore } from '../stores/playerStore'
import { useSettingsStore } from '../stores/settingsStore'
import { focusTvAny, notifyTvRouteChange, tvState } from '../mobile/tv/remoteControl'
import { appDialog } from '../ui/dialog/service'
import '../mobile/theme.css'

const route = useRoute()
const router = useRouter()
const player = usePlayerStore()
const settings = useSettingsStore()

// 黑胶风格只影响首页；底栏 / 横屏侧栏始终复用经典布局
const uiStyle = computed<'classic' | 'demo'>(() =>
  settings.appearance.uiStyle === 'demo' ? 'demo' : 'classic'
)

const onOpenSettings = (e: Event): void => {
  const section = (e as CustomEvent<{ section?: string }>).detail?.section
  if (player.isPlayerPageShown) player.setPlayerPageShown(false)
  router.push(section ? `/settings/${section}` : '/settings')
}

const onTvNavigate = (e: Event): void => {
  const path = (e as CustomEvent<string>).detail
  if (typeof path === 'string' && path.startsWith('/')) router.push(path)
}

/**
 * 电视返回键（原生 MainActivity 转发 mobile:back）：
 * 弹窗 / 弹层 / 播放页各自先消费；没人消费时这里负责路由后退，首页则确认退出。
 */
const onTvBack = (event: Event): void => {
  if (!tvState.active) return
  if (player.isPlayerPageShown) return
  if (document.querySelector('[data-tv-layer="sheet"], [data-tv-layer="dialog"]')) return
  event.preventDefault()
  if (route.name && route.name !== 'home') {
    router.back()
    return
  }
  void appDialog
    .confirm('要退出 SuchMusic 吗？', {
      title: '退出应用',
      confirmText: '退出',
      cancelText: '继续听歌'
    })
    .then((exit) => {
      if (exit) void App.exitApp()
    })
}

let removeBackListener: (() => void) | null = null

onMounted(() => {
  document.body.classList.add('is-mobile')
  window.addEventListener('open-settings', onOpenSettings)
  window.addEventListener('tv:navigate', onTvNavigate)
  window.addEventListener('mobile:back', onTvBack)

  // 安卓返回键 / 侧边返回手势：播放页优先收起，其次路由后退，首页则最小化保持后台播放；
  // 电视首页再按返回时先确认退出，避免误触直接退出应用。
  if (Capacitor.isNativePlatform()) {
    void App.addListener('backButton', async () => {
      const consumed = !window.dispatchEvent(new CustomEvent('mobile:back', { cancelable: true }))
      if (consumed) return
      if (player.isPlayerPageShown) {
        player.setPlayerPageShown(false)
        return
      }
      if (route.name && route.name !== 'home') {
        router.back()
        return
      }
      if (tvState.active) {
        const exit = await appDialog.confirm('要退出 SuchMusic 吗？', {
          title: '退出应用',
          confirmText: '退出',
          cancelText: '继续听歌'
        })
        if (exit) void App.exitApp()
        return
      }
      void App.minimizeApp()
    }).then((handle) => {
      removeBackListener = () => void handle.remove()
    })
  }
})

onBeforeUnmount(() => {
  window.removeEventListener('open-settings', onOpenSettings)
  window.removeEventListener('tv:navigate', onTvNavigate)
  window.removeEventListener('mobile:back', onTvBack)
  removeBackListener?.()
})

// 路由切换后重新给遥控器落焦
watch(
  () => route.fullPath,
  () => notifyTvRouteChange()
)

// 播放页打开/关闭后也可能需要重新落焦
watch(
  () => player.isPlayerPageShown,
  (shown) => {
    if (shown) {
      notifyTvRouteChange()
    } else {
      // 关闭播放页后回到刚才浏览的内容，而不是把焦点丢回侧栏
      notifyTvRouteChange()
      focusTvAny(['.daily-card', '.mp-song-row', '.pl-card', '.home-head'], 680)
    }
  }
)

// 沉浸式页面（歌单详情、设置子页）隐藏底栏，内容全屏
const immersiveRoutes = ['online-playlist', 'playlist-detail', 'settings-section']
const isImmersive = computed(() => immersiveRoutes.includes(route.name as string))

const { isLandscape } = useLandscape()
</script>

<template>
  <div class="mobile-layout" :class="[`ui-${uiStyle}`, { 'tv-layout': tvState.active }]">
    <div class="mobile-content" :class="{ immersive: isImmersive }">
      <router-view v-slot="{ Component }">
        <transition name="page-fade" mode="out-in">
          <component :is="Component" />
        </transition>
      </router-view>
    </div>

    <!-- 桌面 PlayerBar 在移动端仅提供播放逻辑与播放页，不渲染 UI -->
    <PlayerBar />

    <template v-if="!isImmersive">
      <!-- 横屏（含电视）：统一使用手机横屏的左侧图标导航坞；
           竖屏使用经典胶囊底栏。电视不再单独展开一整列文字侧栏。 -->
      <LandscapeDock v-if="isLandscape" />
      <PlayerDock v-else />
    </template>
  </div>
</template>

<style scoped>
.mobile-layout {
  height: 100vh;
  height: 100dvh;
  width: 100vw;
  display: flex;
  flex-direction: column;
  overflow: hidden;
  background: var(--mp-bg, #f5f5f7);
}

.mobile-content {
  flex: 1;
  overflow: hidden;
  display: flex;
  flex-direction: column;
  min-height: 0;
  /* 避让状态栏（edge-to-edge） */
  /* 至少避让 24px：WebView 重载后原生注入的 --safe-area-inset-top 可能暂时丢失 */
  padding-top: max(24px, var(--sat, 0px));
}

/* 沉浸式页面不避让状态栏（自带头部处理） */
.mobile-content.immersive {
  padding-top: 0;
}

/* 页面切换动画（缩短时长：out-in 模式下每次跳转要串行等待两段） */
.page-fade-enter-active,
.page-fade-leave-active {
  transition: opacity 0.16s ease;
}

.page-fade-enter-from,
.page-fade-leave-to {
  opacity: 0;
}

/* ============ 横屏：左导航栏 + 右内容的左右布局 ============ */
@media (orientation: landscape) {
  .mobile-layout {
    flex-direction: row;
  }

  .mobile-content {
    /* 左侧导航栏（.mp-dock，见 theme.css）在 DOM 中位于其后，
       flex order 默认 0 会排在内容前，形成左栏右内容 */
    order: 2;
    /* 横屏状态栏由原生粘性沉浸隐藏；固定小边距，
       不用 --sat，避免下拉短暂唤出状态栏时布局跳动 */
    padding-top: 10px;
  }

  .mobile-content.immersive {
    padding-top: 0;
  }
}

/* ============ 电视：10-foot 安全边距 ============ */
.tv-layout {
  flex-direction: row;
}

.tv-layout .mobile-content {
  order: 2;
  padding-top: 0;
}

.tv-layout .mobile-content.immersive {
  padding-top: 0;
}
</style>
