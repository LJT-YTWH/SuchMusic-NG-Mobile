<script setup lang="ts">
import { nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import AppIcon from '../AppIcon.vue'
import { dialogState, dismissDialog, settleDialog } from './service'

/**
 * 统一弹窗宿主：挂在 MobileLayout 根部，所有 confirm / prompt / actions 都由它渲染。
 * 样式完全走皮肤变量，三套 UI 自动保持一致。
 */
const inputRef = ref<HTMLInputElement | null>(null)
const inputValue = ref('')

watch(
  () => dialogState.current?.id,
  async (id) => {
    if (!id) return
    const current = dialogState.current
    inputValue.value = current?.defaultValue || ''
    if (current?.kind === 'prompt') {
      await nextTick()
      inputRef.value?.focus()
      inputRef.value?.select()
    }
  }
)

function confirm(): void {
  const current = dialogState.current
  if (!current) return
  if (current.kind === 'prompt') {
    settleDialog(inputValue.value)
    return
  }
  settleDialog(current.kind === 'alert' ? true : true)
}

function cancel(): void {
  const current = dialogState.current
  if (!current) return
  settleDialog(current.kind === 'prompt' ? null : false)
}

function choose(key: string): void {
  settleDialog(key)
}

function onMask(): void {
  dismissDialog()
}

/** 安卓返回键 / 电视返回键：先关闭弹窗，不触发页面后退 */
function onAppBack(event: Event): void {
  if (!dialogState.current) return
  event.preventDefault()
  dismissDialog()
}

onMounted(() => window.addEventListener('mobile:back', onAppBack))
onBeforeUnmount(() => window.removeEventListener('mobile:back', onAppBack))
</script>

<template>
  <Teleport to="body">
    <Transition name="adlg">
      <div
        v-if="dialogState.current"
        class="adlg-root"
        data-tv-layer="dialog"
        :data-tone="dialogState.current.danger ? 'danger' : 'default'"
      >
        <div class="adlg-mask" @click="onMask"></div>

        <section
          class="adlg-card"
          role="dialog"
          aria-modal="true"
          :aria-label="dialogState.current.title || '弹窗'"
        >
          <header v-if="dialogState.current.title" class="adlg-head">
            <h2 class="adlg-title">{{ dialogState.current.title }}</h2>
            <button
              v-if="dialogState.current.dismissible"
              type="button"
              class="adlg-close"
              aria-label="关闭"
              @click="cancel"
            >
              <AppIcon name="close" :size="18" />
            </button>
          </header>

          <div class="adlg-body">
            <p v-if="dialogState.current.message" class="adlg-message">
              {{ dialogState.current.message }}
            </p>

            <div v-if="dialogState.current.kind === 'prompt'" class="adlg-input">
              <input
                ref="inputRef"
                v-model="inputValue"
                type="text"
                :placeholder="dialogState.current.placeholder"
                enterkeyhint="done"
                @keyup.enter="confirm"
              />
            </div>

            <div v-if="dialogState.current.kind === 'actions'" class="adlg-actions">
              <button
                v-for="item in dialogState.current.actions"
                :key="item.key"
                type="button"
                class="adlg-action"
                :class="{ danger: item.tone === 'danger' }"
                :disabled="item.disabled"
                @click="choose(item.key)"
              >
                <span v-if="item.icon" class="adlg-action-icon">
                  <AppIcon :name="item.icon" :size="20" />
                </span>
                <span class="adlg-action-main">
                  <span class="adlg-action-label">{{ item.label }}</span>
                  <span v-if="item.description" class="adlg-action-desc">{{ item.description }}</span>
                </span>
                <AppIcon v-if="!item.disabled" name="chevron-right" :size="17" class="adlg-action-arrow" />
              </button>
            </div>
          </div>

          <footer v-if="dialogState.current.kind !== 'actions'" class="adlg-foot">
            <button
              v-if="dialogState.current.kind !== 'alert'"
              type="button"
              class="adlg-btn ghost"
              @click="cancel"
            >
              {{ dialogState.current.cancelText }}
            </button>
            <button
              type="button"
              class="adlg-btn primary"
              data-tv-initial="true"
              :class="{ danger: dialogState.current.danger }"
              @click="confirm"
            >
              {{ dialogState.current.confirmText }}
            </button>
          </footer>
        </section>
      </div>
    </Transition>
  </Teleport>
</template>

<style>
.adlg-root {
  position: fixed;
  inset: 0;
  z-index: 3200;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 24px;
  box-sizing: border-box;
  --adlg-bg: var(--mp-bg-elevated, #fff);
  --adlg-text: var(--mp-text, #1c1c1e);
  --adlg-text2: var(--mp-text-2, rgba(60, 60, 67, 0.6));
  --adlg-fill: var(--mp-fill, rgba(120, 120, 128, 0.12));
  --adlg-line: var(--mp-separator, rgba(60, 60, 67, 0.08));
  --adlg-radius: var(--mp-r-lg, 28px);
  --adlg-primary: var(--mp-primary, #2c8efd);
  --adlg-danger: var(--mp-danger, #ff3b30);
}

.adlg-mask {
  position: absolute;
  inset: 0;
  background: rgba(0, 0, 0, 0.46);
}

.adlg-card {
  position: relative;
  width: min(430px, 100%);
  max-height: min(78vh, 640px);
  max-height: min(78dvh, 640px);
  display: flex;
  flex-direction: column;
  box-sizing: border-box;
  padding: 22px 22px calc(18px + var(--sab, 0px));
  background: var(--adlg-bg);
  color: var(--adlg-text);
  border-radius: var(--adlg-radius);
  box-shadow:
    0 32px 72px -28px rgba(0, 0, 0, 0.42),
    0 10px 24px -16px rgba(0, 0, 0, 0.24);
  border: 0.5px solid color-mix(in srgb, var(--adlg-text) 9%, transparent);
  will-change: transform, opacity;
}

.adlg-head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 14px;
  flex-shrink: 0;
}

.adlg-title {
  margin: 0;
  font-size: 18px;
  font-weight: 700;
  letter-spacing: -0.2px;
  line-height: 1.35;
  color: var(--adlg-text);
}

.adlg-close {
  width: 30px;
  height: 30px;
  margin: -4px -4px 0 0;
  border: 0;
  border-radius: 50%;
  background: var(--adlg-fill);
  color: var(--adlg-text2);
  display: flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
  transition:
    transform 0.16s cubic-bezier(0.32, 0.72, 0.35, 1),
    background 0.16s ease;
}

.adlg-close:active {
  transform: scale(0.88);
  background: color-mix(in srgb, var(--adlg-text) 16%, transparent);
}

.adlg-body {
  min-height: 0;
  overflow-y: auto;
  overscroll-behavior: contain;
  -webkit-overflow-scrolling: touch;
  display: flex;
  flex-direction: column;
  gap: 16px;
  padding: 12px 0 4px;
}

.adlg-message {
  margin: 0;
  font-size: 14.5px;
  line-height: 1.62;
  color: var(--adlg-text2);
  white-space: pre-wrap;
  word-break: break-word;
}

.adlg-input input {
  width: 100%;
  height: 46px;
  box-sizing: border-box;
  padding: 0 16px;
  border: 1.5px solid color-mix(in srgb, var(--adlg-primary) 36%, transparent);
  border-radius: 15px;
  background: var(--adlg-fill);
  color: var(--adlg-text);
  font-size: 15px;
  outline: none;
  transition: border-color 0.16s ease;
}

.adlg-input input:focus {
  border-color: var(--adlg-primary);
}

.adlg-actions {
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.adlg-action {
  display: flex;
  align-items: center;
  gap: 12px;
  width: 100%;
  min-height: 52px;
  padding: 10px 12px;
  border: 0;
  border-radius: 16px;
  background: var(--adlg-fill);
  color: var(--adlg-text);
  text-align: left;
  transition:
    transform 0.15s cubic-bezier(0.32, 0.72, 0.35, 1),
    background 0.15s ease;
}

.adlg-action:active {
  transform: scale(0.975);
  background: color-mix(in srgb, var(--adlg-text) 14%, transparent);
}

.adlg-action:disabled {
  opacity: 0.42;
  pointer-events: none;
}

.adlg-action-icon {
  width: 34px;
  height: 34px;
  border-radius: 11px;
  display: flex;
  align-items: center;
  justify-content: center;
  background: color-mix(in srgb, var(--adlg-primary) 14%, transparent);
  color: var(--adlg-primary);
  flex-shrink: 0;
}

.adlg-action.danger .adlg-action-icon {
  background: color-mix(in srgb, var(--adlg-danger) 14%, transparent);
  color: var(--adlg-danger);
}

.adlg-action-main {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 2px;
}

.adlg-action-label {
  font-size: 14.5px;
  font-weight: 600;
}

.adlg-action.danger .adlg-action-label {
  color: var(--adlg-danger);
}

.adlg-action-desc {
  font-size: 12px;
  color: var(--adlg-text2);
}

.adlg-action-arrow {
  color: var(--adlg-text2);
  opacity: 0.6;
}

.adlg-foot {
  display: flex;
  gap: 10px;
  padding-top: 14px;
  flex-shrink: 0;
}

.adlg-btn {
  flex: 1;
  height: 46px;
  border: 0;
  border-radius: 15px;
  font-size: 15px;
  font-weight: 650;
  transition:
    transform 0.15s cubic-bezier(0.32, 0.72, 0.35, 1),
    opacity 0.15s ease;
}

.adlg-btn:active {
  transform: scale(0.97);
  opacity: 0.9;
}

.adlg-btn.ghost {
  background: var(--adlg-fill);
  color: var(--adlg-text);
}

.adlg-btn.primary {
  background: var(--adlg-primary);
  color: #fff;
}

.adlg-btn.primary.danger {
  background: var(--adlg-danger);
}

/* ---- 皮肤细节 ---- */





/* ---- 动画：只动 transform / opacity ---- */
.adlg-enter-active .adlg-mask,
.adlg-leave-active .adlg-mask {
  transition: opacity 0.2s ease;
}

.adlg-enter-active .adlg-card {
  transition:
    opacity 0.22s ease,
    transform 0.28s cubic-bezier(0.22, 1, 0.36, 1);
}

.adlg-leave-active .adlg-card {
  transition:
    opacity 0.16s ease,
    transform 0.18s ease;
}

.adlg-enter-from .adlg-mask,
.adlg-leave-to .adlg-mask {
  opacity: 0;
}

.adlg-enter-from .adlg-card {
  opacity: 0;
  transform: translateY(14px) scale(0.965);
}

.adlg-leave-to .adlg-card {
  opacity: 0;
  transform: translateY(6px) scale(0.985);
}

/* 轻量模式：去掉位移动画，仅保留淡入淡出 */
html[data-perf='lite'] .adlg-enter-from .adlg-card,
html[data-perf='lite'] .adlg-leave-to .adlg-card {
  transform: none;
}

@media (max-width: 340px) {
  .adlg-root {
    padding: 16px;
  }

  .adlg-card {
    padding-left: 18px;
    padding-right: 18px;
  }

  .adlg-foot {
    flex-direction: column-reverse;
  }
}
</style>
