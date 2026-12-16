import { defineStore } from 'pinia'
import { Capacitor } from '@capacitor/core'
import { useSettingsStore } from './settingsStore'
import { usePlayerStore } from './playerStore'
import { formatQuality } from '../utils/quality'
import { isNativeMobile } from '../platform'

export interface LocalSong {
  id: number | string
  name: string
  al?: { name: string; picUrl?: string }
  ar?: { name: string }[]
  filePath?: string
  dt?: number
  picUrl?: string
  /** 列表缩略图（移动端本地歌曲由原生写入 96px 小图，降低列表解码内存） */
  thumb?: string
  lyrics?: string
  quality?: string
  bitrate?: number
  sampleRate?: number
  /** 元数据已解析完成（含“无内嵌封面”的结果），避免每次扫描重复触发原生提取 */
  metaDone?: boolean
  [key: string]: any
}

interface LocalMetaCacheEntry {
  name?: string
  artists?: string[]
  album?: string
  dt?: number
  bitrate?: number
  sampleRate?: number
  quality?: string
  coverFile?: string
  coverThumbFile?: string
  size?: number
  mtime?: number
  at?: number
}

interface LocalMusicState {
  songs: LocalSong[]
  loading: boolean
  fillingMeta: boolean
}

const META_CACHE_KEY = 'such.local-meta-cache.v2'

function loadMetaCache(): Record<string, LocalMetaCacheEntry> {
  try {
    // 清理 1.6.2 初版可能已失效的封面缓存条目（封面文件曾放在会被系统清理的 cacheDir）
    localStorage.removeItem('such.local-meta-cache.v1')
    const raw = localStorage.getItem(META_CACHE_KEY)
    if (!raw) return {}
    const parsed = JSON.parse(raw)
    return parsed && typeof parsed === 'object' ? parsed : {}
  } catch {
    return {}
  }
}

let persistTimer: number | undefined
let metaCacheDirty = false

function persistMetaCache(): void {
  persistTimer = undefined
  if (!metaCacheDirty) return
  metaCacheDirty = false
  try {
    localStorage.setItem(META_CACHE_KEY, JSON.stringify(metaCache))
  } catch {
    // 存储限额或隐私模式下忽略，缓存只影响速度不影响功能
  }
}

function schedulePersist(): void {
  metaCacheDirty = true
  if (persistTimer) return
  persistTimer = window.setTimeout(persistMetaCache, 1200)
}

const metaCache: Record<string, LocalMetaCacheEntry> = loadMetaCache()
const scanFileInfo = new Map<string, { size?: number; modified?: number }>()

function localFileUrl(filePath: string): string {
  try {
    if (isNativeMobile) return Capacitor.convertFileSrc(filePath)
  } catch {
    // ignore
  }
  return ''
}

/** 把缓存条目写回歌曲对象（扫描时应用，一次赋值只触发一次渲染） */
function applyCacheEntry(
  song: LocalSong,
  entry: LocalMetaCacheEntry,
  opts: { thumbAvailable?: boolean } = {}
): void {
  if (entry.name) song.name = entry.name
  if (entry.artists && entry.artists.length) song.ar = entry.artists.map((name) => ({ name }))
  if (entry.album) {
    song.al = { ...(song.al || {}), name: entry.album }
  }
  if (typeof entry.dt === 'number' && entry.dt > 0) song.dt = entry.dt
  if (typeof entry.bitrate === 'number' && entry.bitrate > 0) song.bitrate = entry.bitrate
  if (typeof entry.sampleRate === 'number' && entry.sampleRate > 0) song.sampleRate = entry.sampleRate
  if (entry.quality) song.quality = entry.quality
  let mainUrl = ''
  if (entry.coverFile) {
    mainUrl = localFileUrl(entry.coverFile)
    if (mainUrl) song.picUrl = mainUrl
  }
  if (entry.coverThumbFile && opts.thumbAvailable !== false) {
    const url = localFileUrl(entry.coverThumbFile)
    if (url) song.thumb = url
  } else if (mainUrl) {
    // 缩略图文件丢失时用主封面兜底，列表仍然有封面可显示
    song.thumb = mainUrl
  }
  song.metaDone = true
}

export const useLocalMusicStore = defineStore('localMusic', {
  state: (): LocalMusicState => ({
    songs: [],
    loading: false,
    fillingMeta: false
  }),
  actions: {
    async scanMusic() {
      if (this.loading) return
      this.loading = true
      const settingsStore = useSettingsStore()

      try {
        const rawDirs = settingsStore.local.scanDirs
        const plainDirs = Array.isArray(rawDirs) ? [...rawDirs] : []

        // @ts-ignore
        const result = (await window.electron.ipcRenderer.invoke(
          'local-music:scan',
          plainDirs.length ? plainDirs : undefined
        )) as {
          rootDir: string
          rootDirs?: string[]
          tracks: Array<{
            id: string
            name: string
            filePath: string
            ar: { name: string }[]
            al: { name: string }
            dt?: number
            quality?: string
            size?: number
            modified?: number
          }>
        }

        scanFileInfo.clear()
        const list: LocalSong[] = result.tracks.map((t) => {
          scanFileInfo.set(t.filePath, { size: t.size, modified: t.modified })
          return {
            id: t.id,
            name: t.name,
            ar: t.ar,
            al: t.al,
            filePath: t.filePath,
            dt: t.dt,
            quality: t.quality ?? 'Standard'
          }
        })

        // 1.6.2：复用元数据缓存前，批量校验封面文件是否仍存在；
        // 文件丢失（例如被系统清理缓存）或校验失败时不标记 metaDone，交给 fillMeta 重新解析。
        const pendingCache: Array<{
          song: LocalSong
          entry: LocalMetaCacheEntry
          mainPath?: string
          thumbPath?: string
        }> = []
        result.tracks.forEach((t, i) => {
          const entry = metaCache[t.filePath]
          if (
            !entry ||
            typeof t.modified !== 'number' ||
            entry.size !== t.size ||
            entry.mtime !== t.modified
          ) {
            return
          }
          const song = list[i]
          if (!entry.coverFile) {
            // 合法的“无内嵌封面”缓存直接复用
            applyCacheEntry(song, entry)
            return
          }
          pendingCache.push({
            song,
            entry,
            mainPath: entry.coverFile,
            thumbPath: entry.coverThumbFile
          })
        })

        if (pendingCache.length) {
          if (!isNativeMobile) {
            for (const item of pendingCache) {
              delete metaCache[item.song.filePath as string]
              schedulePersist()
            }
          } else {
            const checkPaths: string[] = []
            const indexMap: Array<{ mainIdx: number; thumbIdx: number }> = []
            for (const item of pendingCache) {
              const mainIdx = checkPaths.push(item.mainPath as string) - 1
              const thumbIdx = item.thumbPath ? checkPaths.push(item.thumbPath) - 1 : -1
              indexMap.push({ mainIdx, thumbIdx })
            }
            let exists: boolean[] = []
            try {
              // @ts-ignore
              const r = (await window.electron.ipcRenderer.invoke(
                'local-music:files-exist',
                checkPaths
              )) as { exists?: boolean[] }
              exists = Array.isArray(r?.exists) ? r.exists : []
            } catch {
              exists = []
            }
            pendingCache.forEach((item, idx) => {
              const map = indexMap[idx]
              const mainOk = exists[map.mainIdx] === true
              if (!mainOk) {
                // 缓存里的封面文件已经不存在：删掉这条缓存，fillMeta 会重新走原生解析
                delete metaCache[item.song.filePath as string]
                schedulePersist()
                return
              }
              applyCacheEntry(item.song, item.entry, {
                thumbAvailable: map.thumbIdx >= 0 && exists[map.thumbIdx] === true
              })
            })
          }
        }

        this.songs = list
        // 扫描完成时同步当前歌曲封面（修复旧缓存里保存的失效封面地址）
        const current = usePlayerStore().currentSong
        if (current?.filePath) {
          const matched = list.find((s) => s.filePath === current.filePath)
          if (matched?.picUrl && current.cover !== matched.picUrl) {
            usePlayerStore().setCover(matched.picUrl)
          }
        }
        void this.fillMeta()
      } catch (error) {
        console.error('扫描本地音乐失败', error)
        throw error
      } finally {
        this.loading = false
      }
    },

    async fillMeta() {
      if (this.fillingMeta) return
      this.fillingMeta = true
      const playerStore = usePlayerStore()
      const mobile = isNativeMobile

      const applyResult = (
        song: LocalSong,
        result: {
          durationMs?: number
          bitrate?: number
          sampleRate?: number
          cover?: { mimeType: string; base64: string }
          coverFile?: string
          coverThumbFile?: string
          title?: string
          artists?: string[]
          album?: string
          lyrics?: string
          hasCover?: boolean
          failed?: boolean
        }
      ): void => {
        if (result.lyrics) {
          song.lyrics = result.lyrics
          if (playerStore.currentSong?.id === song.id && !playerStore.currentSong.lyrics) {
            playerStore.setLyrics(result.lyrics)
          }
        }

        if (typeof result.durationMs === 'number' && result.durationMs > 0 && !song.dt) {
          song.dt = result.durationMs
        }

        let coverUrl = ''
        if (result.coverFile) {
          coverUrl = localFileUrl(result.coverFile)
        }
        if (!coverUrl && result.cover && result.cover.base64) {
          coverUrl = `data:${result.cover.mimeType};base64,${result.cover.base64}`
        }
        if (coverUrl && !song.picUrl) {
          song.picUrl = coverUrl
          if (
            playerStore.currentSong?.id === song.id &&
            playerStore.currentSong.cover !== coverUrl
          ) {
            playerStore.setCover(coverUrl)
          }
        }
        if (result.coverThumbFile) {
          const thumbUrl = localFileUrl(result.coverThumbFile)
          if (thumbUrl) song.thumb = thumbUrl
        }

        if (result.title) song.name = result.title

        if (result.artists && result.artists.length > 0) {
          if (!song.ar || song.ar.length === 0 || song.ar[0].name === '本地音乐') {
            song.ar = result.artists.map((n) => ({ name: n }))
          }
        }

        if (result.album) {
          if (!song.al) {
            song.al = { name: result.album }
          } else {
            song.al.name = result.album
          }
        }

        if (typeof result.bitrate === 'number' && result.bitrate > 0) {
          song.bitrate = result.bitrate
        }
        if (typeof result.sampleRate === 'number' && result.sampleRate > 0) {
          song.sampleRate = result.sampleRate
        }
        if (
          (typeof result.bitrate === 'number' && result.bitrate > 0) ||
          (typeof result.sampleRate === 'number' && result.sampleRate > 0)
        ) {
          song.quality = formatQuality(result.bitrate, result.sampleRate)
        }

        const hasCoverData = !!coverUrl
        const incompleteCover = result.hasCover === true && !hasCoverData
        const hasUsefulMeta =
          (typeof result.durationMs === 'number' && result.durationMs > 0) ||
          !!result.title ||
          !!result.album ||
          (result.artists && result.artists.length > 0) ||
          hasCoverData
        if (result.failed || incompleteCover || !hasUsefulMeta) {
          // 解析失败 / 封面文件没写成功：不要标记完成，也不要写死到缓存，下次扫描还会重试
          song.metaDone = false
          return
        }
        song.metaDone = true

        // 写入持久化缓存（仅移动端有文件指纹与文件封面路径时缓存）
        if (mobile && song.filePath) {
          const info = song.filePath ? scanFileInfo.get(song.filePath) : undefined
          if (info && typeof info.modified === 'number') {
            metaCache[song.filePath] = {
              name: song.name,
              artists: song.ar?.map((a) => a.name),
              album: song.al?.name,
              dt: song.dt,
              bitrate: song.bitrate,
              sampleRate: song.sampleRate,
              quality: song.quality,
              coverFile: result.coverFile,
              coverThumbFile: result.coverThumbFile,
              size: info.size,
              mtime: info.modified,
              at: Date.now()
            }
            schedulePersist()
          }
        }
      }

      try {
        const targets = this.songs.filter((song) => {
          if (!song.filePath) return false
          if (song.metaDone) return false
          const missingBasic =
            !song.dt || !song.picUrl || !song.name || !song.ar || song.ar.length === 0
          const isPlaceholderArtist =
            song.ar && song.ar.length > 0 && song.ar[0].name === '本地音乐'
          return missingBasic || isPlaceholderArtist
        })

        if (!targets.length) return

        // 批量写入响应式状态：每 24 首合并一次，避免 1000+ 次零碎更新把列表反复重算/重绘
        const pending: Array<{ song: LocalSong; result: Parameters<typeof applyResult>[1] }> = []
        const flush = (): void => {
          if (!pending.length) return
          const batch = pending.splice(0)
          for (const item of batch) {
            try {
              applyResult(item.song, item.result)
            } catch (e) {
              console.error('应用歌曲 meta 失败', e)
            }
          }
        }
        let flushTimer: number | undefined
        const queue = (song: LocalSong, result: Parameters<typeof applyResult>[1]): void => {
          pending.push({ song, result })
          if (pending.length >= 24) {
            if (flushTimer) {
              clearTimeout(flushTimer)
              flushTimer = undefined
            }
            flush()
          } else if (!flushTimer) {
            flushTimer = window.setTimeout(() => {
              flushTimer = undefined
              flush()
            }, 180)
          }
        }

        // 限制并发，避免大量文件同时读取导致内存溢出（移动端尤为重要）
        const CONCURRENCY = 3
        const runWithLimit = async (
          items: LocalSong[],
          worker: (song: LocalSong) => Promise<void>
        ): Promise<void> => {
          let index = 0
          const runners = Array.from({ length: Math.min(CONCURRENCY, items.length) }, async () => {
            while (index < items.length) {
              const current = items[index++]
              await worker(current)
            }
          })
          await Promise.all(runners)
        }

        await runWithLimit(targets, async (song) => {
          if (!song.filePath) return
          try {
            // @ts-ignore
            const result = (await window.electron.ipcRenderer.invoke(
              'local-music:get-meta',
              song.filePath,
              mobile ? { coverAsFile: true, skipLyrics: true } : undefined
            )) as Parameters<typeof applyResult>[1]
            queue(song, result || {})
          } catch (error) {
            console.error('读取歌曲 meta 失败', song.filePath, error)
            queue(song, { failed: true })
          }
        })

        if (flushTimer) {
          clearTimeout(flushTimer)
          flushTimer = undefined
        }
        flush()
      } finally {
        this.fillingMeta = false
        // 清理过期/过多的缓存条目
        const keys = Object.keys(metaCache)
        if (keys.length > 4000) {
          keys.sort((a, b) => (metaCache[a].at || 0) - (metaCache[b].at || 0))
          for (const k of keys.slice(0, keys.length - 4000)) delete metaCache[k]
        }
        if (metaCacheDirty) {
          if (persistTimer) {
            clearTimeout(persistTimer)
            persistTimer = undefined
          }
          persistMetaCache()
        }
      }
    }
  }
})
