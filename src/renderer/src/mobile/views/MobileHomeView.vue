<script setup lang="ts">
import { computed } from 'vue'
import { useSettingsStore } from '../../stores/settingsStore'
import ClassicHome from './home/ClassicHome.vue'
import DemoHome from './home/DemoHome.vue'

/**
 * 首页分发器：按设置里的界面风格渲染不同首页。
 * 黑胶风格只替换首页；其他页面与底栏仍然使用经典社区版 UI。
 */
const settings = useSettingsStore()
const uiStyle = computed(() => settings.appearance.uiStyle || 'classic')
</script>

<template>
  <DemoHome v-if="uiStyle === 'demo'" />
  <ClassicHome v-else />
</template>
