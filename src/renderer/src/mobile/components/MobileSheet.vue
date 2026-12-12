<script setup lang="ts">
import AppSheet from '../../ui/dialog/AppSheet.vue'

/**
 * 兼容层：旧代码统一使用 <MobileSheet>，内部已切换到 1.6.0 的 AppSheet。
 * 竖屏为底部弹层，横屏为居中卡片，动效与遮罩在所有 UI 皮肤下保持一致。
 */
withDefaults(
  defineProps<{
    show: boolean
    title?: string
    meta?: string
  }>(),
  { title: '', meta: '' }
)

const emit = defineEmits<{ (e: 'update:show', v: boolean): void }>()
</script>

<template>
  <AppSheet
    :show="show"
    :title="title"
    :subtitle="meta"
    max-height="84dvh"
    @update:show="emit('update:show', $event)"
  >
    <slot />
  </AppSheet>
</template>
