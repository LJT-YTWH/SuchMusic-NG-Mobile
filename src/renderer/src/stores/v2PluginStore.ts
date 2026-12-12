/**
 * Such 插件 v2 商店（移动端）
 *
 * 负责：安装 / 卸载 / 启停 / 设置 / 持久化 / 运行时分发。
 * 插件代码保存在 localStorage（单个插件 < 1MB，容量足够），运行时按需构建。
 */
import { computed, ref } from 'vue'
import { defineStore } from 'pinia'
import {
  V2PluginRuntime,
  parsePluginHeader,
  type SuchHeader,
  type SuchSettingDecl,
  type SuchSourceDecl,
  type V2Candidate,
  type V2SearchPage,
  type V2Track
} from '../platform/mobile/pluginHost/v2/runtime'

const STORAGE_KEY = 'such.v2.plugins.v1'
const MAX_CODE_BYTES = 2 * 1024 * 1024

export interface V2PluginEntry {
  id: string
  header: SuchHeader
  code: string
  enabled: boolean
  sources: SuchSourceDecl[]
  settingsSchema: SuchSettingDecl[]
  settings: Record<string, unknown>
  storage: Record<string, string>
  installedAt: number
  origin?: string
  error?: string
}

export interface V2SourceOption {
  /** 全局唯一：`pluginId::sourceKey` */
  key: string
  label: string
  pluginId: string
  pluginName: string
  sourceKey: string
  sourceName: string
  actions: string[]
  qualities: string[]
}

interface PersistedShape {
  version: 1
  plugins: Omit<V2PluginEntry, 'error'>[]
}

function readPersisted(): V2PluginEntry[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    if (!raw) return []
    const parsed = JSON.parse(raw) as PersistedShape
    if (!parsed || !Array.isArray(parsed.plugins)) return []
    return parsed.plugins
      .filter((p) => p && p.id && p.code)
      .map((p) => ({ ...p, error: undefined }))
  } catch {
    return []
  }
}

function writePersisted(entries: V2PluginEntry[]): void {
  const payload: PersistedShape = {
    version: 1,
    plugins: entries.map(({ error: _error, ...rest }) => rest)
  }
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(payload))
  } catch (e) {
    console.error('[v2Plugin] 持久化失败', e)
  }
}

export const useV2PluginStore = defineStore('v2Plugin', () => {
  const plugins = ref<V2PluginEntry[]>([])
  const loaded = ref(false)
  const installing = ref(false)
  const runtimeErrors = ref<Record<string, string>>({})

  const runtimes = new Map<string, V2PluginRuntime>()

  const enabledPlugins = computed(() => plugins.value.filter((p) => p.enabled && !runtimeErrors.value[p.id]))

  /** 搜索页可选的音源列表 */
  const sourceOptions = computed<V2SourceOption[]>(() => {
    const out: V2SourceOption[] = []
    for (const p of enabledPlugins.value) {
      for (const s of p.sources) {
        if (!s.actions.includes('musicSearch')) continue
        out.push({
          key: `${p.id}::${s.key}`,
          label: s.name,
          pluginId: p.id,
          pluginName: p.header.name,
          sourceKey: s.key,
          sourceName: s.name,
          actions: s.actions,
          qualities: s.qualities
        })
      }
    }
    return out
  })

  const hasPlayableSource = computed(() => enabledPlugins.value.length > 0)

  // ==================== 生命周期 ====================

  function hydrate(): void {
    if (loaded.value) return
    loaded.value = true
    plugins.value = readPersisted()
    for (const p of plugins.value) {
      if (p.enabled) bootRuntime(p)
    }
  }

  function bootRuntime(entry: V2PluginEntry): V2PluginRuntime | null {
    const old = runtimes.get(entry.id)
    if (old) old.dispose()
    runtimeErrors.value = { ...runtimeErrors.value, [entry.id]: '' }
    try {
      const runtime = new V2PluginRuntime({
        code: entry.code,
        header: entry.header,
        settings: entry.settings,
        storage: entry.storage,
        onStorageChange: (next) => {
          const target = plugins.value.find((p) => p.id === entry.id)
          if (!target) return
          target.storage = next
          writePersisted(plugins.value)
        },
        onLog: (level, args) => {
          if (level === 'error') console.error(`[v2:${entry.id}]`, ...args)
        }
      })
      runtime.boot()
      runtimes.set(entry.id, runtime)
      // 运行时声明的 sources / settings 可能与持久化快照不同（插件升级），以运行时为准
      entry.sources = runtime.sources
      entry.settingsSchema = runtime.settingsSchema
      return runtime
    } catch (e) {
      const message = e instanceof Error ? e.message : String(e)
      runtimeErrors.value = { ...runtimeErrors.value, [entry.id]: message }
      entry.error = message
      return null
    }
  }

  // ==================== 安装 / 卸载 ====================

  async function installFromCode(code: string, origin?: string): Promise<V2PluginEntry> {
    installing.value = true
    try {
      const trimmed = String(code || '').trim()
      if (!trimmed) throw new Error('插件代码为空')
      if (new Blob([trimmed]).size > MAX_CODE_BYTES) throw new Error('插件超过 2MB 上限')

      const provisional = parsePluginHeader(trimmed)
      if (!provisional.id) throw new Error('插件头缺少 @id，无法安装')
      if (provisional.apiLevel > 2) {
        throw new Error(`插件要求 API Level ${provisional.apiLevel}，当前客户端仅支持 2`)
      }

      const existing = plugins.value.find((p) => p.id === provisional.id)
      const entry: V2PluginEntry = {
        id: provisional.id,
        header: provisional,
        code: trimmed,
        enabled: true,
        sources: [],
        settingsSchema: [],
        settings: existing?.settings ? { ...existing.settings } : {},
        storage: existing?.storage ? { ...existing.storage } : {},
        installedAt: Date.now(),
        origin,
        error: undefined
      }

      // 先试跑，确保插件能注册出音源
      const runtime = bootRuntime({
        ...entry,
        // bootRuntime 内部会写 plugins，这里先临时放一个占位，失败时回滚
        ...entry
      })
      if (!runtime) {
        throw new Error(runtimeErrors.value[entry.id] || '插件加载失败')
      }
      entry.sources = runtime.sources
      entry.settingsSchema = runtime.settingsSchema

      const idx = plugins.value.findIndex((p) => p.id === entry.id)
      if (idx >= 0) plugins.value[idx] = entry
      else plugins.value.push(entry)
      writePersisted(plugins.value)
      bootRuntime(entry)
      return entry
    } finally {
      installing.value = false
    }
  }

  async function importFromFile(): Promise<{ canceled?: boolean; plugin?: V2PluginEntry }> {
    const { SuchLocalMusic } = await import('../platform/mobile/native')
    const picked = await SuchLocalMusic.pickTextFiles()
    if (picked.canceled || !picked.files.length) return { canceled: true }
    const file = picked.files[0]
    const plugin = await installFromCode(file.content, file.name)
    return { plugin }
  }

  async function importFromUrl(url: string): Promise<V2PluginEntry> {
    installing.value = true
    try {
      const res = await fetch(url, { method: 'GET' })
      if (!res.ok) throw new Error(`下载失败：HTTP ${res.status}`)
      const text = await res.text()
      return await installFromCode(text, url)
    } finally {
      installing.value = false
    }
  }

  function remove(id: string): void {
    const runtime = runtimes.get(id)
    if (runtime) {
      runtime.dispose()
      runtimes.delete(id)
    }
    plugins.value = plugins.value.filter((p) => p.id !== id)
    const next = { ...runtimeErrors.value }
    delete next[id]
    runtimeErrors.value = next
    writePersisted(plugins.value)
  }

  function setEnabled(id: string, enabled: boolean): void {
    const entry = plugins.value.find((p) => p.id === id)
    if (!entry) return
    entry.enabled = enabled
    if (enabled) {
      bootRuntime(entry)
    } else {
      runtimes.get(id)?.dispose()
      runtimes.delete(id)
    }
    writePersisted(plugins.value)
  }

  function updateSettings(id: string, values: Record<string, unknown>): void {
    const entry = plugins.value.find((p) => p.id === id)
    if (!entry) return
    entry.settings = { ...entry.settings, ...values }
    runtimes.get(id)?.setSettings(entry.settings)
    writePersisted(plugins.value)
  }

  // ==================== 能力分发 ====================

  function splitKey(key: string): { pluginId: string; sourceKey: string } {
    const i = key.indexOf('::')
    if (i < 0) throw new Error(`非法音源标识：${key}`)
    return { pluginId: key.slice(0, i), sourceKey: key.slice(i + 2) }
  }

  function runtimeFor(pluginId: string): V2PluginRuntime {
    const existing = runtimes.get(pluginId)
    if (existing) return existing
    const entry = plugins.value.find((p) => p.id === pluginId)
    if (!entry) throw new Error(`插件未安装：${pluginId}`)
    const runtime = bootRuntime(entry)
    if (!runtime) throw new Error(runtimeErrors.value[pluginId] || '插件加载失败')
    return runtime
  }

  async function search(
    sourceKey: string,
    keyword: string,
    page = 1,
    limit = 20
  ): Promise<V2SearchPage> {
    const { pluginId, sourceKey: sk } = splitKey(sourceKey)
    return runtimeFor(pluginId).search(sk, keyword, page, limit)
  }

  async function resolveUrl(
    pluginId: string,
    sourceKey: string,
    musicInfo: V2Candidate,
    quality = '320k'
  ): Promise<{ url: string; expire?: number; headers?: Record<string, string> }> {
    hydrate()
    return runtimeFor(pluginId).resolveUrl(sourceKey, musicInfo, quality)
  }

  async function lyric(pluginId: string, sourceKey: string, musicInfo: V2Candidate): Promise<string | null> {
    hydrate()
    try {
      const res = await runtimeFor(pluginId).lyric(sourceKey, musicInfo)
      return res?.lyric || null
    } catch {
      return null
    }
  }

  async function pic(pluginId: string, sourceKey: string, musicInfo: V2Candidate): Promise<string | null> {
    hydrate()
    try {
      return await runtimeFor(pluginId).pic(sourceKey, musicInfo)
    } catch {
      return null
    }
  }

  function findTrackSource(track: { pluginId?: string; sourceKey?: string }): V2SourceOption | undefined {
    if (!track.pluginId || !track.sourceKey) return undefined
    return sourceOptions.value.find(
      (s) => s.pluginId === track.pluginId && s.sourceKey === track.sourceKey
    )
  }

  return {
    plugins,
    loaded,
    installing,
    runtimeErrors,
    enabledPlugins,
    sourceOptions,
    hasPlayableSource,
    hydrate,
    installFromCode,
    importFromFile,
    importFromUrl,
    remove,
    setEnabled,
    updateSettings,
    search,
    resolveUrl,
    lyric,
    pic,
    findTrackSource
  }
})

/** 供非组件环境（如 playerStore）按需读取 */
export function getV2PluginEntry(id: string): V2PluginEntry | undefined {
  return readPersisted().find((p) => p.id === id)
}

export type { V2Track }
