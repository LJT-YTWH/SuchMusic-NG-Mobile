<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { NSpin, useMessage } from 'naive-ui'
import { useSettingsStore } from '../../../../stores/settingsStore'
import { usePluginStore } from '../../../../stores/pluginStore'
import { useV2PluginStore, type V2PluginEntry } from '../../../../stores/v2PluginStore'
import PluginWidgetSheet from '../../../components/PluginWidgetSheet.vue'
import AppSheet from '../../../../ui/dialog/AppSheet.vue'
import AppIcon from '../../../../ui/AppIcon.vue'
import { appDialog } from '../../../../ui/dialog/service'
import type { Plugin } from '../../../../types/plugin'

// 音源与插件：首选平台、首选音质、v2 拓展、旧版插件
const settingsStore = useSettingsStore()
const pluginStore = usePluginStore()
const v2Store = useV2PluginStore()
const message = useMessage()

const platforms = [
  { label: '所有平台', value: 'all' },
  { label: '网易云', value: 'wy' },
  { label: 'QQ音乐', value: 'tx' },
  { label: '酷狗', value: 'kg' },
  { label: '酷我', value: 'kw' },
  { label: '咪咕', value: 'mg' }
]

const qualities = [
  { label: '标准 128k', value: '128k' },
  { label: '高品质 320k', value: '320k' },
  { label: '无损 FLAC', value: 'flac' },
  { label: 'Hi-Res', value: 'hires' }
]

const pluginUrl = ref('')
const showPluginUrlInput = ref(false)
const pluginsLoading = ref(false)

// UI 组件插件面板
const showWidgetSheet = ref(false)
const currentWidgetPlugin = ref<Plugin | null>(null)

function openWidget(plugin: Plugin): void {
  currentWidgetPlugin.value = plugin
  showWidgetSheet.value = true
}

async function refreshPlugins(): Promise<void> {
  pluginsLoading.value = true
  try {
    await pluginStore.loadAllPlugins()
  } finally {
    pluginsLoading.value = false
  }
}

async function importFromFile(): Promise<void> {
  const result = await pluginStore.importPluginFromFile()
  if (result && 'error' in result && result.error) {
    message.error(String(result.error))
  } else if (result && 'plugin' in result && result.plugin) {
    message.success('插件导入成功')
    await refreshPlugins()
  }
}

async function importFromUrl(): Promise<void> {
  const url = pluginUrl.value.trim()
  if (!url) return
  const result = await pluginStore.importPluginFromUrl(url)
  if (result && 'error' in result && result.error) {
    message.error(String(result.error))
  } else if (result && 'plugin' in result && result.plugin) {
    message.success('插件导入成功')
    pluginUrl.value = ''
    showPluginUrlInput.value = false
    await refreshPlugins()
  }
}

async function togglePlugin(id: string, status?: string): Promise<void> {
  try {
    if (status === 'active') {
      await pluginStore.deactivatePlugin(id)
    } else {
      await pluginStore.activatePlugin(id)
      message.success('插件已激活')
    }
    await refreshPlugins()
  } catch (e) {
    message.error(e instanceof Error ? e.message : '操作失败')
  }
}

function uninstallPlugin(id: string, name: string): void {
  void (async () => {
    const ok = await appDialog.confirm(`卸载后该插件提供的音源将立即不可用。`, {
      title: `卸载「${name}」`,
      confirmText: '卸载',
      danger: true
    })
    if (!ok) return
    await pluginStore.uninstallPlugin(id)
    message.success('已卸载')
    await refreshPlugins()
  })()
}

// ==================== v2 拓展 ====================

const v2Url = ref('')
const showV2Url = ref(false)
const v2SettingsOpen = ref(false)
const v2Editing = ref<V2PluginEntry | null>(null)
const v2Draft = ref<Record<string, unknown>>({})

const v2List = computed(() => v2Store.plugins)

async function importV2File(): Promise<void> {
  try {
    const res = await v2Store.importFromFile()
    if (res.canceled) return
    if (res.plugin) message.success(`已安装「${res.plugin.header.name}」`)
  } catch (e) {
    message.error(e instanceof Error ? e.message : '导入失败')
  }
}

async function importV2Url(): Promise<void> {
  const url = v2Url.value.trim()
  if (!url) return
  try {
    const plugin = await v2Store.importFromUrl(url)
    message.success(`已安装「${plugin.header.name}」`)
    v2Url.value = ''
    showV2Url.value = false
  } catch (e) {
    message.error(e instanceof Error ? e.message : '导入失败')
  }
}

function openV2Settings(plugin: V2PluginEntry): void {
  v2Editing.value = plugin
  v2Draft.value = { ...plugin.settings }
  v2SettingsOpen.value = true
}

function saveV2Settings(): void {
  if (!v2Editing.value) return
  v2Store.updateSettings(v2Editing.value.id, v2Draft.value)
  v2SettingsOpen.value = false
  message.success('设置已保存')
}

function removeV2(plugin: V2PluginEntry): void {
  void (async () => {
    const ok = await appDialog.confirm('卸载后该音源将从搜索与播放中移除。', {
      title: `卸载「${plugin.header.name}」`,
      confirmText: '卸载',
      danger: true
    })
    if (!ok) return
    v2Store.remove(plugin.id)
    message.success('已卸载')
  })()
}

onMounted(() => {
  v2Store.hydrate()
  void refreshPlugins()
})
</script>

<template>
  <div class="sp-panel">
    <div class="mp-section-title">首选平台</div>
    <div class="chip-wrap">
      <span
        v-for="p in platforms"
        :key="p.value"
        class="mp-chip"
        :class="{ active: settingsStore.source.preferredPlatform === p.value }"
        @click="settingsStore.source.preferredPlatform = p.value"
      >
        {{ p.label }}
      </span>
    </div>

    <div class="mp-section-title">首选音质</div>
    <div class="chip-wrap">
      <span
        v-for="q in qualities"
        :key="q.value"
        class="mp-chip"
        :class="{ active: settingsStore.source.preferredQuality === q.value }"
        @click="settingsStore.source.preferredQuality = q.value"
      >
        {{ q.label }}
      </span>
    </div>

    <div class="mp-section-title">音源拓展（Such v2）</div>
    <div class="mp-list setting-list">
      <div v-for="p in v2List" :key="p.id" class="plugin-row v2-row">
        <div class="plugin-main">
          <div class="plugin-name">
            {{ p.header.name }}
            <span class="plugin-badge" :class="{ off: !p.enabled }">{{ p.enabled ? '已启用' : '已停用' }}</span>
          </div>
          <div class="plugin-sub">
            v{{ p.header.version }} · {{ p.header.author }} · {{ p.sources.map((s) => s.name).join(' / ') }}
          </div>
          <div v-if="v2Store.runtimeErrors[p.id]" class="v2-error">
            {{ v2Store.runtimeErrors[p.id] }}
          </div>
        </div>
        <div class="plugin-actions">
          <span v-if="p.settingsSchema.length" class="plugin-btn" @click="openV2Settings(p)">设置</span>
          <span class="plugin-btn" @click="v2Store.setEnabled(p.id, !p.enabled)">{{ p.enabled ? '停用' : '启用' }}</span>
          <span class="plugin-btn danger" @click="removeV2(p)">卸载</span>
        </div>
      </div>

      <div v-if="!v2List.length" class="empty-plugins">
        尚未安装 Such v2 音源拓展。安装后可搜索 Apple Music、酷狗等平台。
      </div>

      <div class="setting-row" @click="importV2File">
        <span class="row-label"><AppIcon name="folder" :size="18" class="row-ic" />从文件导入 v2 拓展</span>
        <AppIcon name="chevron-right" :size="15" class="row-arrow" />
      </div>
      <div class="setting-row" @click="showV2Url = !showV2Url">
        <span class="row-label"><AppIcon name="link" :size="18" class="row-ic" />从 URL 导入 v2 拓展</span>
        <AppIcon :name="showV2Url ? 'chevron-down' : 'chevron-right'" :size="15" class="row-arrow" />
      </div>
      <div v-if="showV2Url" class="url-input-row">
        <div class="mp-input">
          <input v-model="v2Url" placeholder="https://…/plugin.js" @keyup.enter="importV2Url" />
        </div>
        <button class="mp-btn-primary url-btn" :disabled="v2Store.installing" @click="importV2Url">
          {{ v2Store.installing ? '导入中' : '导入' }}
        </button>
      </div>
    </div>

    <div class="mp-section-title">音源插件（旧版）</div>
    <div class="mp-list setting-list">
      <div class="setting-row" @click="importFromFile">
        <span class="row-label"><i class="mgc_folder_3_line row-ic"></i>从文件导入插件</span>
        <i class="mgc_arrow_right_line row-arrow"></i>
      </div>
      <div class="setting-row" @click="showPluginUrlInput = !showPluginUrlInput">
        <span class="row-label"><i class="mgc_link_line row-ic"></i>从 URL 导入插件</span>
        <i class="mgc_arrow_right_line row-arrow"></i>
      </div>
      <div v-if="showPluginUrlInput" class="url-input-row">
        <div class="mp-input">
          <input v-model="pluginUrl" placeholder="https://…/plugin.js" @keyup.enter="importFromUrl" />
        </div>
        <button class="mp-btn-primary url-btn" @click="importFromUrl">导入</button>
      </div>
    </div>

    <div v-if="pluginsLoading" class="mp-loading"><n-spin size="small" /></div>
    <div v-else class="mp-list setting-list">
      <div v-if="!pluginStore.installedPlugins.length" class="empty-plugins">
        尚未安装插件，安装后可解锁多平台音源
      </div>
      <div v-for="p in pluginStore.installedPlugins" :key="p.id" class="plugin-row">
        <div class="plugin-main">
          <div class="plugin-name">
            {{ p.info.name }}
            <span v-if="p.isUIWidget" class="plugin-badge widget">UI 组件</span>
            <span v-else-if="p.status === 'active'" class="plugin-badge">已激活</span>
          </div>
          <div class="plugin-sub">
            v{{ p.info.version }} · {{ p.info.author }}
            <template v-if="!p.isUIWidget">
              · {{ p.sources.map((s) => s.name).join(' / ') }}
            </template>
          </div>
        </div>
        <div class="plugin-actions">
          <span v-if="p.isUIWidget" class="plugin-btn" @click="openWidget(p)">打开</span>
          <span v-else class="plugin-btn" @click="togglePlugin(p.id, p.status)">
            {{ p.status === 'active' ? '停用' : '激活' }}
          </span>
          <span class="plugin-btn danger" @click="uninstallPlugin(p.id, p.info.name)">卸载</span>
        </div>
      </div>
    </div>

    <!-- UI 组件插件面板 -->
    <PluginWidgetSheet v-model:show="showWidgetSheet" :plugin="currentWidgetPlugin" />

    <!-- v2 拓展设置 -->
    <AppSheet v-model:show="v2SettingsOpen" :title="v2Editing?.header.name || '拓展设置'" subtitle="修改后立即生效">
      <div v-if="v2Editing" class="v2-settings">
        <div v-for="field in v2Editing.settingsSchema" :key="field.key" class="v2-field">
          <div class="v2-field-label">{{ field.label || field.key }}</div>
          <div v-if="field.description" class="v2-field-desc">{{ field.description }}</div>
          <select
            v-if="field.type === 'select' && field.options"
            v-model="v2Draft[field.key]"
            class="v2-select"
          >
            <option v-for="opt in field.options" :key="opt.value" :value="opt.value">{{ opt.label }}</option>
          </select>
          <div v-else class="mp-input">
            <input
              v-model="v2Draft[field.key]"
              :type="field.secret ? 'password' : 'text'"
              :placeholder="field.placeholder || field.default ? String(field.default || '') : ''"
            />
          </div>
        </div>
        <button class="mp-btn-primary v2-save" @click="saveV2Settings">保存设置</button>
      </div>
    </AppSheet>
  </div>
</template>

<style scoped>
.v2-row .plugin-sub {
  line-height: 1.5;
}

.plugin-badge.off {
  background: var(--mp-fill-strong);
  color: var(--mp-text-3);
}

.v2-error {
  margin-top: 4px;
  font-size: 10.5px;
  color: var(--mp-danger);
  word-break: break-word;
}

.v2-settings {
  padding: 2px 20px 20px;
}

.v2-field {
  margin-bottom: 16px;
}

.v2-field-label {
  font-size: 13px;
  font-weight: 650;
  margin-bottom: 4px;
}

.v2-field-desc {
  font-size: 11px;
  color: var(--mp-text-3);
  line-height: 1.5;
  margin-bottom: 8px;
}

.v2-select {
  width: 100%;
  height: 46px;
  border: 0;
  border-radius: 14px;
  background: var(--mp-fill);
  color: var(--mp-text);
  font-size: 13px;
  padding: 0 12px;
}

.v2-save {
  width: 100%;
  height: 48px;
  margin-top: 4px;
}
</style>
