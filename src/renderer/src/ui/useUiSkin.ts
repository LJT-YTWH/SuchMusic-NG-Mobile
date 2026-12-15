import { computed, ref, watch, type ComputedRef } from 'vue'
import { useSettingsStore } from '../stores/settingsStore'
import { applyTvMode } from '../mobile/tv/remoteControl'

/**
 * 两套界面皮肤：
 * - classic：社区版原有 UI（经典样式）
 * - demo：首页 UI demo 的黑胶唱片仪表盘（跟随主题色）
 */
export type UiStyle = 'classic' | 'demo'
export type PerformanceMode = 'auto' | 'high' | 'lite'
export type TvModeSetting = 'auto' | 'on' | 'off'

export const UI_STYLE_META: Record<
  UiStyle,
  { label: string; sub: string; description: string }
> = {
  classic: {
    label: '经典',
    sub: '经典样式',
    description: '社区版原有界面：分组卡片、毛玻璃底栏与沉浸式大标题'
  },
  demo: {
    label: '黑胶',
    sub: '唱片仪表盘',
    description: '黑胶唱片仪表盘：每日推荐、热搜与歌单同屏，强调色跟随主题色'
  }
}

/** 低端设备自动降级：核心数 / 内存任一项偏低即进入轻量模式 */
export function detectLowEndDevice(): boolean {
  try {
    const cores = navigator.hardwareConcurrency || 8
    const memory = (navigator as unknown as { deviceMemory?: number }).deviceMemory || 8
    return cores <= 4 || memory <= 4
  } catch {
    return false
  }
}

/** 当前是否处于省电轻量模式（响应式，供 Cover Flow/虚拟列表等组件降级使用） */
export const perfLite = ref(false)

function applyPerformanceMode(mode: PerformanceMode): void {
  const lite = mode === 'lite' || (mode === 'auto' && detectLowEndDevice())
  perfLite.value = lite
  document.documentElement.dataset.perf = lite ? 'lite' : 'high'
  document.body.classList.toggle('perf-lite', lite)
}

/** 把设置同步到 <html>：CSS 皮肤全部由 data-* 驱动，切换无需重载页面 */
function applySkinToDom(): void {
  const settings = useSettingsStore()
  const root = document.documentElement
  const ui = (settings.appearance.uiStyle || 'classic') as UiStyle
  root.dataset.ui = ui
  applyPerformanceMode((settings.appearance.performanceMode || 'auto') as PerformanceMode)
  applyTvMode((settings.appearance.tvMode || 'auto') as TvModeSetting)
}

/**
 * 在应用根部调用一次：建立对设置的反应式同步。
 * 返回当前皮肤风格，供布局与页面分支使用。
 */
export function installUiSkin(): { uiStyle: ComputedRef<UiStyle> } {
  const settings = useSettingsStore()
  const uiStyle = computed<UiStyle>(() => (settings.appearance.uiStyle || 'classic') as UiStyle)

  watch(
    () => [
      settings.appearance.uiStyle,
      settings.appearance.performanceMode,
      settings.appearance.tvMode
    ],
    applySkinToDom,
    { immediate: true }
  )

  return { uiStyle }
}
