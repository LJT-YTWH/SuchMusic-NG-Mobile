/**
 * Such 插件系统 v2 —— 移动端运行时
 *
 * 与 PC 版 `src/plugin/host.ts` 的契约保持一致：
 * 插件通过 `such.register({ sources, settings })` 声明音源，
 * 通过 `such.on('musicSearch' | 'musicUrl' | 'musicLyric' | 'musicPic', handler)` 提供能力。
 *
 * 沙箱基于 `new Function`，只注入白名单 API；网络统一走 CapacitorHttp（绕过 WebView CORS）。
 */
import { CapacitorHttp } from '@capacitor/core'
import { inflateSync, deflateSync } from 'fflate'
import SparkMD5 from 'spark-md5'

export type SuchAction = 'musicSearch' | 'musicUrl' | 'musicLyric' | 'musicPic'

export interface SuchSourceDecl {
  key: string
  name: string
  actions: SuchAction[]
  qualities: string[]
}

export interface SuchSettingDecl {
  key: string
  type?: string
  label?: string
  description?: string
  default?: unknown
  options?: { label: string; value: string }[]
  secret?: boolean
  placeholder?: string
}

export interface SuchHeader {
  id: string
  name: string
  version: string
  author: string
  description: string
  apiLevel: number
  grants: string[]
}

export interface V2Candidate {
  id: string
  name: string
  singer?: string
  album?: string
  durationMs?: number
  cover?: string
  [k: string]: unknown
}

export interface V2Track {
  pluginId: string
  sourceKey: string
  sourceName: string
  id: string
  title: string
  artist: string
  album?: string
  cover?: string
  durationMs?: number
  ref: V2Candidate
  qualities: string[]
  playable: boolean
}

export interface V2SearchPage {
  list: V2Track[]
  hasMore: boolean
  total?: number
}

export interface V2PluginSnapshot {
  header: SuchHeader
  sources: SuchSourceDecl[]
  settingsSchema: SuchSettingDecl[]
}

const ACTIONS: SuchAction[] = ['musicSearch', 'musicUrl', 'musicLyric', 'musicPic']
const CALL_TIMEOUT = 20_000
const CANDIDATE_MAX_BYTES = 8 * 1024

// ==================== 头部解析 ====================

/**
 * 从插件文件头 JSDoc 中读取元信息。
 * 支持 `@id xxx` / `@name xxx` 逐行写法，缺失时回退到文件名或代码摘要。
 */
export function parsePluginHeader(code: string, fallbackId = ''): SuchHeader {
  const head = code.slice(0, 6000)
  const pick = (key: string): string => {
    const m = head.match(new RegExp(`@${key}\\s+([^\\n*]+)`))
    return m ? m[1].trim() : ''
  }
  const grantsRaw = pick('grant')
  const level = Number(pick('apiLevel') || 1)
  return {
    id: pick('id') || fallbackId,
    name: pick('name') || '未命名音源',
    version: pick('version') || '0.0.0',
    author: pick('author') || '未知作者',
    description: pick('description') || '',
    apiLevel: Number.isFinite(level) && level > 0 ? level : 1,
    grants: grantsRaw
      ? grantsRaw
          .split(/[\s,|]+/)
          .map((s) => s.trim())
          .filter(Boolean)
      : ['network']
  }
}

// ==================== 工具函数 ====================

function decodeBase64ToBytes(input: string): Uint8Array {
  const clean = String(input || '').replace(/\s+/g, '')
  const bin = atob(clean)
  const out = new Uint8Array(bin.length)
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i)
  return out
}

function bytesToBase64(bytes: Uint8Array): string {
  let bin = ''
  const chunk = 0x8000
  for (let i = 0; i < bytes.length; i += chunk) {
    bin += String.fromCharCode(...bytes.subarray(i, i + chunk))
  }
  return btoa(bin)
}

function utf8Decode(bytes: Uint8Array): string {
  return new TextDecoder('utf-8').decode(bytes)
}

function utf8Encode(text: string): Uint8Array {
  return new TextEncoder().encode(text)
}

/** 插件可能把 ArrayBuffer / 普通数组 / Buffer 形态传进来，统一成 Uint8Array */
function toBytes(input: unknown): Uint8Array {
  if (input instanceof Uint8Array) return input
  if (input instanceof ArrayBuffer) return new Uint8Array(input)
  if (ArrayBuffer.isView(input)) {
    return new Uint8Array(input.buffer, input.byteOffset, input.byteLength)
  }
  if (Array.isArray(input)) return Uint8Array.from(input as number[])
  if (typeof input === 'string') return utf8Encode(input)
  return new Uint8Array(0)
}

/** 递归剥离无法结构化克隆的值，并按 8KiB 上限裁剪候选 */
function sanitizeCandidate(raw: unknown): V2Candidate | null {
  if (!raw || typeof raw !== 'object') return null
  let json: string
  try {
    json = JSON.stringify(raw)
  } catch {
    return null
  }
  if (!json) return null
  let obj: Record<string, unknown>
  try {
    obj = JSON.parse(json)
  } catch {
    return null
  }
  const id = obj.id ?? obj.songmid ?? obj.songId ?? obj.hash
  const name = obj.name ?? obj.title ?? obj.songname
  if (id === undefined || id === null || id === '' || !name) return null
  obj.id = String(id)
  obj.name = String(name)
  if (obj.singer === undefined && obj.artist !== undefined) obj.singer = obj.artist
  if (obj.album === undefined && obj.albumName !== undefined) obj.album = obj.albumName
  if (obj.durationMs === undefined && obj.interval !== undefined) {
    const n = Number(obj.interval)
    if (Number.isFinite(n) && n > 0) obj.durationMs = n > 1000 ? n : n * 1000
  }
  if (obj.durationMs === undefined && obj.duration !== undefined) {
    const n = Number(obj.duration)
    if (Number.isFinite(n) && n > 0) obj.durationMs = n
  }
  const size = utf8Encode(JSON.stringify(obj)).length
  if (size > CANDIDATE_MAX_BYTES) return null
  return obj as V2Candidate
}

// ==================== 运行时 ====================

export interface V2RuntimeOptions {
  code: string
  header: SuchHeader
  settings: Record<string, unknown>
  storage: Record<string, string>
  onStorageChange: (next: Record<string, string>) => void
  onLog: (level: string, args: unknown[]) => void
}

export class V2PluginRuntime {
  readonly header: SuchHeader
  sources: SuchSourceDecl[] = []
  settingsSchema: SuchSettingDecl[] = []
  private handlers = new Map<SuchAction, (payload: unknown) => unknown>()
  private settings: Record<string, unknown> = {}
  private storage: Record<string, string> = {}
  private disposed = false

  constructor(private opts: V2RuntimeOptions) {
    this.header = opts.header
    this.settings = { ...opts.settings }
    this.storage = { ...opts.storage }
  }

  /** 执行插件代码，收集声明。任何异常都会向调用方抛出。 */
  boot(): void {
    const such = this.buildApi()
    const consoleShim = {
      log: (...a: unknown[]) => this.log('info', a),
      info: (...a: unknown[]) => this.log('info', a),
      warn: (...a: unknown[]) => this.log('warn', a),
      error: (...a: unknown[]) => this.log('error', a),
      debug: (...a: unknown[]) => this.log('debug', a)
    }
    // eslint-disable-next-line no-new-func
    const fn = new Function('such', 'console', 'setTimeout', 'clearTimeout', `"use strict";\n${this.opts.code}`)
    fn(such, consoleShim, setTimeout, clearTimeout)
    if (!this.sources.length) {
      throw new Error('插件没有通过 such.register 声明任何音源')
    }
  }

  dispose(): void {
    this.disposed = true
    this.handlers.clear()
  }

  snapshot(): V2PluginSnapshot {
    return {
      header: this.header,
      sources: this.sources.map((s) => ({ ...s, actions: [...s.actions], qualities: [...s.qualities] })),
      settingsSchema: this.settingsSchema.map((s) => ({ ...s }))
    }
  }

  getSettings(): Record<string, unknown> {
    return { ...this.settings }
  }

  setSettings(next: Record<string, unknown>): void {
    this.settings = { ...this.settings, ...next }
  }

  getStorage(): Record<string, string> {
    return { ...this.storage }
  }

  // ---------- 能力调用 ----------

  async search(sourceKey: string, keyword: string, page = 1, limit = 20): Promise<V2SearchPage> {
    const decl = this.requireSource(sourceKey, 'musicSearch')
    const raw = (await this.call('musicSearch', { source: decl.key, keyword, page, limit })) as {
      list?: unknown[]
      total?: number
      hasMore?: boolean
    }
    const list: V2Track[] = []
    for (const item of Array.isArray(raw?.list) ? raw.list : []) {
      const c = sanitizeCandidate(item)
      if (c) list.push(this.toTrack(c, decl))
    }
    const total = typeof raw?.total === 'number' ? raw.total : undefined
    const hasMore =
      typeof raw?.hasMore === 'boolean'
        ? raw.hasMore
        : total !== undefined
          ? page * limit < total
          : list.length >= limit
    return { list, hasMore, total }
  }

  async resolveUrl(
    sourceKey: string,
    musicInfo: V2Candidate,
    quality: string
  ): Promise<{ url: string; expire?: number; headers?: Record<string, string> }> {
    const decl = this.requireSource(sourceKey, 'musicUrl')
    const q = decl.qualities.includes(quality) ? quality : decl.qualities[0] || quality
    const raw = (await this.call('musicUrl', { source: decl.key, musicInfo, quality: q })) as {
      url?: string
      expire?: number
      headers?: Record<string, string>
      requestHeaders?: Record<string, string>
    }
    const url = typeof raw?.url === 'string' ? raw.url : ''
    if (!url) throw new Error(`「${this.header.name}」未返回播放地址`)
    return {
      url,
      expire: typeof raw?.expire === 'number' ? raw.expire : undefined,
      headers: raw?.headers || raw?.requestHeaders
    }
  }

  async lyric(sourceKey: string, musicInfo: V2Candidate): Promise<{ lyric: string; tlyric?: string } | null> {
    const decl = this.requireSource(sourceKey, 'musicLyric')
    const raw = (await this.call('musicLyric', { source: decl.key, musicInfo })) as {
      lyric?: string
      tlyric?: string
    } | null
    if (!raw || typeof raw.lyric !== 'string' || !raw.lyric) return null
    return { lyric: raw.lyric, tlyric: raw.tlyric }
  }

  async pic(sourceKey: string, musicInfo: V2Candidate): Promise<string | null> {
    const decl = this.requireSource(sourceKey, 'musicPic')
    const raw = (await this.call('musicPic', { source: decl.key, musicInfo })) as { url?: string } | null
    return raw && typeof raw.url === 'string' && raw.url ? raw.url : null
  }

  // ---------- 内部 ----------

  private requireSource(key: string, action: SuchAction): SuchSourceDecl {
    const decl = this.sources.find((s) => s.key === key)
    if (!decl) throw new Error(`「${this.header.name}」没有音源「${key}」`)
    if (!decl.actions.includes(action)) throw new Error(`「${this.header.name}」的音源不支持 ${action}`)
    return decl
  }

  private async call(action: SuchAction, payload: unknown): Promise<unknown> {
    if (this.disposed) throw new Error('插件已卸载')
    const handler = this.handlers.get(action)
    if (!handler) throw new Error(`「${this.header.name}」未实现 ${action}`)
    let timer: ReturnType<typeof setTimeout> | null = null
    try {
      const timeout = new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(new Error(`「${this.header.name}」执行 ${action} 超时`)), CALL_TIMEOUT)
      })
      return await Promise.race([Promise.resolve(handler(payload)), timeout])
    } finally {
      if (timer) clearTimeout(timer)
    }
  }

  private toTrack(c: V2Candidate, decl: SuchSourceDecl): V2Track {
    const duration = Number(c.durationMs)
    return {
      pluginId: this.header.id,
      sourceKey: decl.key,
      sourceName: decl.name,
      id: String(c.id),
      title: String(c.name),
      artist: c.singer ? String(c.singer) : '未知歌手',
      album: c.album ? String(c.album) : undefined,
      cover: c.cover ? String(c.cover) : undefined,
      durationMs: Number.isFinite(duration) && duration > 0 ? duration : undefined,
      ref: c,
      qualities: decl.qualities,
      playable: decl.actions.includes('musicUrl')
    }
  }

  private log(level: string, args: unknown[]): void {
    if (level === 'error') console.error(`[plugin:${this.header.id}]`, ...args)
    else if (level === 'warn') console.warn(`[plugin:${this.header.id}]`, ...args)
    else console.log(`[plugin:${this.header.id}]`, ...args)
    this.opts.onLog(level, args)
  }

  private buildApi(): Record<string, unknown> {
    const self = this

    const normalizeActions = (raw: unknown): SuchAction[] => {
      if (!Array.isArray(raw)) return []
      return raw.filter((a): a is SuchAction => ACTIONS.includes(a as SuchAction))
    }

    return {
      register(decl: { sources?: Record<string, unknown>; settings?: unknown[] }) {
        const sources: SuchSourceDecl[] = []
        const rawSources = decl?.sources || {}
        for (const [key, value] of Object.entries(rawSources)) {
          if (!value || typeof value !== 'object') continue
          const v = value as { name?: string; actions?: unknown; qualities?: unknown }
          const actions = normalizeActions(v.actions)
          if (!actions.length) continue
          const qualities = Array.isArray(v.qualities)
            ? v.qualities.map(String).filter(Boolean)
            : ['128k', '320k']
          sources.push({
            key,
            name: v.name ? String(v.name) : key,
            actions,
            qualities
          })
        }
        self.sources = sources
        self.settingsSchema = Array.isArray(decl?.settings)
          ? (decl.settings as SuchSettingDecl[]).filter((s) => s && typeof s === 'object' && s.key)
          : []
      },
      on(action: SuchAction, handler: (payload: unknown) => unknown) {
        if (!ACTIONS.includes(action)) throw new Error(`不支持的插件动作：${String(action)}`)
        if (typeof handler !== 'function') throw new Error(`such.on(${action}) 需要函数`)
        self.handlers.set(action, handler)
      },
      getSetting(key: string) {
        if (key in self.settings) return self.settings[key]
        const schema = self.settingsSchema.find((s) => s.key === key)
        return schema ? schema.default : undefined
      },
      setSetting(key: string, value: unknown) {
        self.settings[key] = value
      },
      storage: {
        // 与 PC 版 SuchApi 保持一致：storage 全部返回 Promise，
        // 插件里常见的 `await such.storage.get(...)` / `such.storage.set(...).then(...)` 才能正常工作。
        async get(key: string) {
          return self.storage[key]
        },
        async set(key: string, value: unknown) {
          self.storage[key] = String(value ?? '')
          self.opts.onStorageChange({ ...self.storage })
        },
        async remove(key: string) {
          delete self.storage[key]
          self.opts.onStorageChange({ ...self.storage })
        },
        async clear() {
          self.storage = {}
          self.opts.onStorageChange({})
        },
        async keys() {
          return Object.keys(self.storage)
        }
      },
      log: {
        debug: (...a: unknown[]) => self.log('debug', a),
        info: (...a: unknown[]) => self.log('info', a),
        warn: (...a: unknown[]) => self.log('warn', a),
        error: (...a: unknown[]) => self.log('error', a)
      },
      async request(
        url: string,
        options?: {
          method?: string
          headers?: Record<string, string>
          body?: unknown
          data?: unknown
          timeout?: number
          responseType?: string
        }
      ) {
        const method = String(options?.method || 'GET').toUpperCase()
        const headers: Record<string, string> = { ...(options?.headers || {}) }
        let data: unknown = options?.body ?? options?.data
        if (data !== undefined && typeof data === 'object' && !(data instanceof ArrayBuffer)) {
          if (!headers['Content-Type'] && !headers['content-type']) {
            headers['Content-Type'] = 'application/json'
          }
          if (headers['Content-Type'] === 'application/json') data = JSON.stringify(data)
        }
        const timeout = Math.max(3000, Number(options?.timeout) || 15000)
        const res = await CapacitorHttp.request({
          url,
          method,
          headers,
          data,
          connectTimeout: timeout,
          readTimeout: timeout,
          responseType: 'text'
        })
        let body: unknown = res.data
        const wantJson =
          options?.responseType === 'json' ||
          String(headers['Accept'] || headers['accept'] || '').includes('json')
        if (wantJson && typeof body === 'string') {
          try {
            body = JSON.parse(body)
          } catch {
            // 保留原始文本，交给插件报错
          }
        }
        return {
          status: res.status,
          ok: res.status >= 200 && res.status < 300,
          headers: res.headers || {},
          body,
          data: body
        }
      },
      utils: {
        crypto: {
          md5(input: unknown) {
            return SparkMD5.hash(String(input ?? ''))
          },
          randomBytes(length: number) {
            const out = new Uint8Array(Math.max(1, length))
            crypto.getRandomValues(out)
            return out
          }
        },
        base64: {
          decode(input: string) {
            return utf8Decode(decodeBase64ToBytes(input))
          },
          encode(input: string) {
            return bytesToBase64(utf8Encode(String(input ?? '')))
          }
        },
        zlib: {
          inflate(input: unknown) {
            return inflateSync(toBytes(input))
          },
          deflate(input: unknown) {
            return deflateSync(toBytes(input))
          }
        },
        buffer: {
          from(input: unknown, encoding?: string) {
            if (typeof input === 'string' && encoding === 'base64') return decodeBase64ToBytes(input)
            if (typeof input === 'string') return utf8Encode(input)
            return toBytes(input)
          },
          bufToString(input: unknown, encoding?: string) {
            const bytes = toBytes(input)
            if (encoding === 'base64') return bytesToBase64(bytes)
            return utf8Decode(bytes)
          },
          concat(list: unknown[]) {
            const parts = list.map(toBytes)
            const total = parts.reduce((n, p) => n + p.length, 0)
            const out = new Uint8Array(total)
            let offset = 0
            for (const p of parts) {
              out.set(p, offset)
              offset += p.length
            }
            return out
          },
          alloc(size: number) {
            return new Uint8Array(size)
          }
        }
      }
    }
  }
}
