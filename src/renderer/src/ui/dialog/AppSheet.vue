<script setup lang="ts">
import { computed, onBeforeUnmount, ref, watch } from 'vue'
import AppIcon from '../AppIcon.vue'

/**
 * 统一底部弹层（1.6.0）
 *
 * 替代原先两套实现（竖屏放大卡片 / 横屏右侧抽屉）：
 * - 同一套结构、同一套动效，三套皮肤自动适配
 * - 手势：下拉关闭（跟手位移，松手回弹），遮罩点击关闭
 * - 返回键：只有最上层弹层响应，嵌套时不会一次全关
 * - 动画只使用 transform / opacity，避免低端机掉帧
 */
const props = withDefaults(
  defineProps<{
    show: boolean
    title?: string
    subtitle?: string
    maxHeight?: string
    dismissible?: boolean
    showHandle?: boolean
    compact?: boolean
  }>(),
  {
    title: '',
    subtitle: '',
    maxHeight: '86dvh',
    dismissible: true,
    showHandle: true,
    compact: false
  }
)

const emit = defineEmits<{ (e: 'update:show', v: boolean): void }>()

let uid = 0
const instanceId = ++uid + Date.now()
const openStack: number[] = []
const isTop = computed(() => openStack[openStack.length - 1] === instanceId)

const panelRef = ref<HTMLElement | null>(null)
const dragY = ref(0)
const dragging = ref(false)
let startY = 0
let startTime = 0
let lastY = 0
let lastTime = 0
let velocity = 0

function requestClose(): void {
  if (!props.dismissible) return
  emit('update:show', false)
}

function onMask(): void {
  requestClose()
}

function onBack(event: Event): void {
  if (!props.show || !isTop.value) return
  event.preventDefault()
  requestClose()
}

function onKeydown(event: KeyboardEvent): void {
  if (!props.show || !isTop.value) return
  if (event.key === 'Escape') {
    event.preventDefault()
    requestClose()
  }
}

function onPointerDown(event: PointerEvent): void {
  if (!props.dismissible || event.button > 0) return
  dragging.value = true
  startY = event.clientY
  lastY = event.clientY
  startTime = performance.now()
  lastTime = startTime
  velocity = 0
  ;(event.currentTarget as HTMLElement).setPointerCapture?.(event.pointerId)
}

function onPointerMove(event: PointerEvent): void {
  if (!dragging.value) return
  const delta = event.clientY - startY
  dragY.value = Math.max(0, delta)
  const now = performance.now()
  if (now - lastTime > 0) velocity = (event.clientY - lastY) / (now - lastTime)
  lastY = event.clientY
  lastTime = now
}

function onPointerUp(): void {
  if (!dragging.value) return
  dragging.value = false
  const height = panelRef.value?.getBoundingClientRect().height || 400
  const elapsed = performance.now() - startTime
  if (dragY.value > Math.min(110, height * 0.22) || (elapsed < 260 && velocity > 0.55)) {
    dragY.value = 0
    requestClose()
  } else {
    dragY.value = 0
  }
}

watch(
  () => props.show,
  (show) => {
    const idx = openStack.indexOf(instanceId)
    if (show && idx === -1) {
      openStack.push(instanceId)
      document.addEventListener('keydown', onKeydown)
      window.addEventListener('mobile:back', onBack)
    } else if (!show && idx !== -1) {
      openStack.splice(idx, 1)
      document.removeEventListener('keydown', onKeydown)
      window.removeEventListener('mobile:back', onBack)
      dragY.value = 0
    }
  },
  { immediate: true }
)

onBeforeUnmount(() => {
  const idx = openStack.indexOf(instanceId)
  if (idx !== -1) openStack.splice(idx, 1)
  document.removeEventListener('keydown', onKeydown)
  window.removeEventListener('mobile:back', onBack)
})

const panelStyle = computed(() => ({
  maxHeight: props.maxHeight,
  '--drag-y': `${dragY.value}px`
}))
</script>

<template>
  <Teleport to="body">
    <Transition name="asheet">
      <div v-if="show" class="asheet-root" data-tv-layer="sheet">
        <div class="asheet-mask" @click="onMask"></div>

        <section
          ref="panelRef"
          class="asheet-panel"
          :class="{ dragging, compact }"
          :style="panelStyle"
          role="dialog"
          aria-modal="true"
          :aria-label="title || '面板'"
        >
          <header
            class="asheet-head"
            @pointerdown="onPointerDown"
            @pointermove="onPointerMove"
            @pointerup="onPointerUp"
            @pointercancel="onPointerUp"
          >
            <span v-if="showHandle" class="asheet-grabber" aria-hidden="true"></span>
            <div v-if="title || subtitle" class="asheet-heading">
              <h2 v-if="title" class="asheet-title">{{ title }}</h2>
              <p v-if="subtitle" class="asheet-sub">{{ subtitle }}</p>
            </div>
            <button
              v-if="dismissible"
              type="button"
              class="asheet-close"
              data-tv-initial="true"
              aria-label="关闭"
              @click="requestClose"
            >
              <AppIcon name="close" :size="18" />
            </button>
          </header>

          <div class="asheet-body">
            <slot />
          </div>

          <footer v-if="$slots.footer" class="asheet-foot">
            <slot name="footer" />
          </footer>
        </section>
      </div>
    </Transition>
  </Teleport>
</template>

<style>
.asheet-root {
  position: fixed;
  inset: 0;
  z-index: 3000;
}

.asheet-mask {
  position: absolute;
  inset: 0;
  background: rgba(0, 0, 0, 0.44);
}

.asheet-panel {
  position: absolute;
  left: 0;
  right: 0;
  bottom: 0;
  margin: 0 auto;
  width: 100%;
  max-width: 560px;
  display: flex;
  flex-direction: column;
  box-sizing: border-box;
  background: var(--mp-bg-elevated, #fff);
  color: var(--mp-text, #1c1c1e);
  border-radius: var(--mp-r-xl, 34px) var(--mp-r-xl, 34px) 0 0;
  box-shadow: 0 -18px 48px -24px rgba(0, 0, 0, 0.4);
  overflow: hidden;
  padding-bottom: var(--sab, 0px);
  will-change: transform;
  transform: translate3d(0, var(--drag-y, 0px), 0);
  transition: transform 0.32s cubic-bezier(0.22, 1, 0.36, 1);
}

.asheet-panel.dragging {
  transition: none;
}

.asheet-head {
  position: relative;
  flex-shrink: 0;
  padding: 10px 20px 8px;
  touch-action: none;
  cursor: grab;
}

.asheet-grabber {
  display: block;
  width: 38px;
  height: 5px;
  margin: 0 auto 8px;
  border-radius: 3px;
  background: var(--mp-text-3, rgba(60, 60, 67, 0.3));
}

.asheet-heading {
  min-width: 0;
  padding-right: 40px;
}

.asheet-title {
  margin: 0;
  font-size: 17px;
  font-weight: 700;
  letter-spacing: -0.2px;
  color: var(--mp-text, #1c1c1e);
}

.asheet-sub {
  margin: 3px 0 0;
  font-size: 12.5px;
  color: var(--mp-text-2, rgba(60, 60, 67, 0.6));
}

.asheet-close {
  position: absolute;
  right: 14px;
  top: 12px;
  width: 30px;
  height: 30px;
  border: 0;
  border-radius: 50%;
  background: var(--mp-fill, rgba(120, 120, 128, 0.12));
  color: var(--mp-text-2, rgba(60, 60, 67, 0.6));
  display: flex;
  align-items: center;
  justify-content: center;
  transition:
    transform 0.16s cubic-bezier(0.32, 0.72, 0.35, 1),
    background 0.16s ease;
}

.asheet-close:active {
  transform: scale(0.88);
}

.asheet-body {
  flex: 1;
  min-height: 0;
  overflow-y: auto;
  overscroll-behavior: contain;
  -webkit-overflow-scrolling: touch;
  padding: 4px 0 8px;
}

.asheet-foot {
  flex-shrink: 0;
  padding: 10px 20px 16px;
  border-top: 0.5px solid var(--mp-separator, rgba(60, 60, 67, 0.08));
}

/* ---- 皮肤 ---- */




/* ---- 动效 ---- */
.asheet-enter-active .asheet-mask,
.asheet-leave-active .asheet-mask {
  transition: opacity 0.22s ease;
}

.asheet-enter-active .asheet-panel {
  transition: transform 0.34s cubic-bezier(0.22, 1, 0.36, 1);
}

.asheet-leave-active .asheet-panel {
  transition: transform 0.24s cubic-bezier(0.4, 0, 1, 1);
}

.asheet-enter-from .asheet-mask,
.asheet-leave-to .asheet-mask {
  opacity: 0;
}

.asheet-enter-from .asheet-panel,
.asheet-leave-to .asheet-panel {
  transform: translate3d(0, 100%, 0);
}

html[data-perf='lite'] .asheet-enter-active .asheet-panel,
html[data-perf='lite'] .asheet-leave-active .asheet-panel {
  transition-duration: 0.2s;
}

/* 横屏平板/电视：弹层居中成一张大卡片，避免横屏满宽 */
@media (orientation: landscape) and (min-width: 760px) {
  .asheet-panel {
    left: 50%;
    right: auto;
    bottom: 50%;
    width: min(620px, 76vw);
    transform: translate(-50%, calc(50% + var(--drag-y, 0px)));
    border-radius: var(--mp-r-xl, 34px);
    max-height: 78vh !important;
    padding-bottom: 0;
  }

  .asheet-enter-from .asheet-panel,
  .asheet-leave-to .asheet-panel {
    transform: translate(-50%, calc(50% + 22px));
    opacity: 0;
  }

  .asheet-enter-active .asheet-panel,
  .asheet-leave-active .asheet-panel {
    transition:
      transform 0.3s cubic-bezier(0.22, 1, 0.36, 1),
      opacity 0.2s ease;
  }
}
</style>
