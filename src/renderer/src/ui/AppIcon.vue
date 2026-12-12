<script setup lang="ts">
import { computed } from 'vue'
import { ICONS, hasIcon } from './icons'

/**
 * 通用 SVG 图标。
 * - name 不在图标表里时回退到圆环，避免渲染空白
 * - 需要无障碍语义时传 label，否则对读屏隐藏
 */
const props = withDefaults(
  defineProps<{
    name: string
    size?: number | string
    stroke?: number
    label?: string
    spin?: boolean
  }>(),
  { size: 22, stroke: 1.8, label: '', spin: false }
)

const inner = computed(() => (hasIcon(props.name) ? ICONS[props.name] : ICONS.circle))
const px = computed(() => (typeof props.size === 'number' ? `${props.size}px` : props.size))
</script>

<template>
  <svg
    class="app-icon"
    :class="{ 'is-spinning': spin }"
    :style="{ width: px, height: px }"
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    :stroke-width="stroke"
    stroke-linecap="round"
    stroke-linejoin="round"
    :role="label ? 'img' : undefined"
    :aria-label="label || undefined"
    :aria-hidden="label ? undefined : 'true'"
    focusable="false"
    v-html="inner"
  />
</template>

<style scoped>
.app-icon {
  display: block;
  flex-shrink: 0;
  overflow: visible;
}

.app-icon.is-spinning {
  animation: app-icon-spin 1s linear infinite;
}

@keyframes app-icon-spin {
  to {
    transform: rotate(360deg);
  }
}
</style>
