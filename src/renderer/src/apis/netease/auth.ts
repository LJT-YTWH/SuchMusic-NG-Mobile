import axios from 'axios'

/**
 * 网易云账号 / 扫码登录（1.6.0，按 PC 版 neteaseService 的逻辑重写）
 *
 * 1.5.x 的问题与修复：
 * - 扫码 check 未带 noCookie，网关会缓存错误 → 加 noCookie + 时间戳 + 失败重试
 * - 803 返回的 cookie 带着 Max-Age / Expires / Path 等属性直接下发 → 统一清洗成 k=v
 * - /login/status 的 profile 可能只有 id 没有 userId → 两者都兼容
 * - 只支持单账号、登录后无法切换 → 多账号列表持久化，随时切换
 * - 登录态只存 localStorage 裸串 → 账号 + 资料一起落盘，重装前可恢复
 */

const API_BASE = 'https://api.enzymeym.top'
const LEGACY_COOKIE_KEY = 'netease_music_cookie'
const ACCOUNTS_KEY = 'netease.accounts.v2'
const ACTIVE_KEY = 'netease.activeUserId.v2'

const http = axios.create({ baseURL: API_BASE, timeout: 30000 })

export interface NeteaseAccount {
  userId: number
  nickname: string
  avatarUrl: string
  cookie: string
  vipType: number
  level: number
  signature?: string
  lastLoginAt: number
}

export interface NeteaseProfile {
  userId: number
  nickname: string
  avatarUrl: string
}

export type QrCheckResponse = {
  code: number
  message?: string
  cookie?: string
  nickname?: string
  avatarUrl?: string
}

// ==================== Cookie 工具 ====================

/** 只保留合法的 k=v，剔除 Max-Age / Expires / Path / Domain / HTTPOnly 等属性 */
export function cleanCookie(raw: string | undefined | null): string {
  if (!raw) return ''
  const seen = new Set<string>()
  const parts: string[] = []
  for (const segment of raw.split(';')) {
    const item = segment.trim()
    if (!item) continue
    const eq = item.indexOf('=')
    if (eq <= 0) continue
    const key = item.slice(0, eq).trim()
    const value = item.slice(eq + 1).trim()
    if (!/^[A-Za-z0-9_%.-]+$/.test(key)) continue
    if (/^(Max-Age|Expires|Path|Domain|HTTPOnly|Secure|SameSite|Priority|Partitioned)$/i.test(key)) continue
    if (seen.has(key)) continue
    seen.add(key)
    parts.push(`${key}=${value}`)
  }
  return parts.join('; ')
}

export function getLoginCookie(): string {
  try {
    return localStorage.getItem(LEGACY_COOKIE_KEY) || ''
  } catch {
    return ''
  }
}

function setLegacyCookie(cookie: string): void {
  try {
    if (cookie) localStorage.setItem(LEGACY_COOKIE_KEY, cookie)
    else localStorage.removeItem(LEGACY_COOKIE_KEY)
  } catch {
    /* ignore */
  }
}

// ==================== 多账号存储 ====================

function safeParse<T>(raw: string | null, fallback: T): T {
  if (!raw) return fallback
  try {
    return JSON.parse(raw) as T
  } catch {
    return fallback
  }
}

export function getAccounts(): NeteaseAccount[] {
  try {
    return safeParse<NeteaseAccount[]>(localStorage.getItem(ACCOUNTS_KEY), [])
  } catch {
    return []
  }
}

function saveAccounts(accounts: NeteaseAccount[]): void {
  try {
    localStorage.setItem(ACCOUNTS_KEY, JSON.stringify(accounts))
  } catch {
    /* ignore */
  }
}

export function getActiveUserId(): number {
  try {
    return Number(localStorage.getItem(ACTIVE_KEY) || 0) || 0
  } catch {
    return 0
  }
}

export function getActiveAccount(): NeteaseAccount | null {
  const uid = getActiveUserId()
  if (!uid) return null
  return getAccounts().find((a) => a.userId === uid) || null
}

/** 把当前账号 cookie 同步给 utils/request 的拦截器 */
export function applyActiveCookie(): void {
  const active = getActiveAccount()
  setLegacyCookie(active?.cookie || '')
}

export function switchAccount(userId: number): boolean {
  const account = getAccounts().find((a) => a.userId === userId)
  if (!account) return false
  try {
    localStorage.setItem(ACTIVE_KEY, String(userId))
  } catch {
    /* ignore */
  }
  setLegacyCookie(account.cookie)
  window.dispatchEvent(new CustomEvent('netease:account-changed', { detail: account }))
  return true
}

export function upsertAccount(account: NeteaseAccount): void {
  const accounts = getAccounts().filter((a) => a.userId !== account.userId)
  accounts.unshift(account)
  saveAccounts(accounts.slice(0, 10))
  try {
    localStorage.setItem(ACTIVE_KEY, String(account.userId))
  } catch {
    /* ignore */
  }
  setLegacyCookie(account.cookie)
  window.dispatchEvent(new CustomEvent('netease:account-changed', { detail: account }))
}

export function removeAccount(userId: number): void {
  const accounts = getAccounts().filter((a) => a.userId !== userId)
  saveAccounts(accounts)
  if (getActiveUserId() === userId) {
    const next = accounts[0]
    if (next) {
      switchAccount(next.userId)
    } else {
      try {
        localStorage.removeItem(ACTIVE_KEY)
      } catch {
        /* ignore */
      }
      setLegacyCookie('')
      window.dispatchEvent(new CustomEvent('netease:account-changed', { detail: null }))
    }
  }
}

// ==================== 接口 ====================

async function withCookie<T>(url: string, params: Record<string, unknown>, cookie: string, attempt = 0): Promise<T> {
  try {
    const res = await http.get<T>(url, {
      params,
      headers: cookie ? { Cookie: cookie } : undefined,
      // 扫码轮询必须绕过缓存
      withCredentials: false
    })
    return res.data
  } catch (e) {
    // 网关偶发 502 / 超时：重试 2 次，避免扫码状态卡死
    if (attempt < 2) {
      await new Promise((r) => setTimeout(r, 350 * (attempt + 1)))
      return withCookie<T>(url, params, cookie, attempt + 1)
    }
    throw e
  }
}

export interface QrKeyResponse {
  code: number
  data?: { unikey?: string }
}

export interface QrCreateResponse {
  code: number
  data?: { qrurl?: string; qrimg?: string }
}

export async function fetchQrKey(): Promise<string> {
  const data = await withCookie<QrKeyResponse>('/login/qr/key', { timestamp: Date.now() }, '')
  const key = data?.data?.unikey
  if (!key) throw new Error('获取登录二维码失败')
  return key
}

export async function fetchQrImage(key: string): Promise<string> {
  // 不再让服务端生成 PNG（qrimg=true 在部分网络下要等几十秒），
  // 只取二维码内容后在本地编码，通常 2 秒内就能显示。
  const data = await withCookie<QrCreateResponse>(
    '/login/qr/create',
    { key, timestamp: Date.now() },
    ''
  )
  const qrurl = data?.data?.qrurl
  if (data?.data?.qrimg) return data.data.qrimg
  if (!qrurl) throw new Error('生成登录二维码失败')
  const QRCode = (await import('qrcode')).default
  return QRCode.toDataURL(qrurl, {
    margin: 1,
    width: 360,
    errorCorrectionLevel: 'M',
    color: { dark: '#0b0b0c', light: '#ffffff' }
  })
}

/** 轮询扫码状态（带 noCookie，避免网关缓存导致一直 801） */
export async function checkQrStatus(key: string): Promise<QrCheckResponse> {
  const data = await withCookie<QrCheckResponse>(
    '/login/qr/check',
    { key, noCookie: true, timestamp: Date.now() },
    ''
  )
  return data
}

interface RawLoginStatus {
  code?: number
  data?: {
    code?: number
    account?: { id?: number; userId?: number } | null
    profile?: {
      userId?: number
      id?: number
      nickname?: string
      avatarUrl?: string
      vipType?: number
      level?: number
      signature?: string
    } | null
  }
}

/** 读取当前 cookie 的登录态，兼容 userId / id 两种字段 */
export async function fetchLoginStatus(cookie = getLoginCookie()): Promise<{
  profile: NeteaseProfile | null
  code: number
  raw: RawLoginStatus['data'] | null
}> {
  try {
    const data = await withCookie<RawLoginStatus>(
      '/login/status',
      { timestamp: Date.now() },
      cookie
    )
    const payload = data?.data
    const profile = payload?.profile
    const uid = Number(profile?.userId ?? profile?.id ?? payload?.account?.id ?? 0)
    if (!profile || !uid) {
      return { profile: null, code: Number(payload?.code || data?.code || 301), raw: payload || null }
    }
    return {
      profile: {
        userId: uid,
        nickname: profile.nickname || '网易云用户',
        avatarUrl: profile.avatarUrl || ''
      },
      code: 200,
      raw: payload || null
    }
  } catch (e) {
    console.warn('[netease] 登录状态查询失败', e)
    return { profile: null, code: 0, raw: null }
  }
}

/** 兼容旧调用：只取 profile */
export async function fetchLoginProfile(): Promise<NeteaseProfile | null> {
  const { profile } = await fetchLoginStatus()
  return profile
}

async function enrichFromUserDetail(userId: number, cookie: string): Promise<Partial<NeteaseAccount>> {
  try {
    const data = await withCookie<{
      code: number
      level?: number
      profile?: { vipType?: number; signature?: string; avatarUrl?: string; nickname?: string }
    }>('/user/detail', { uid: userId, timestamp: Date.now() }, cookie)
    if (data?.profile) {
      return {
        vipType: Number(data.profile.vipType || 0),
        level: Number(data.level || 0),
        nickname: data.profile.nickname,
        avatarUrl: data.profile.avatarUrl,
        signature: data.profile.signature
      }
    }
  } catch {
    /* 资料补全失败不影响登录 */
  }
  return {}
}

/** 803 之后：清洗 cookie → 查询资料 → 写入多账号列表并设为当前 */
export async function completeQrLogin(rawCookie: string, fallback?: { nickname?: string; avatarUrl?: string }): Promise<NeteaseAccount> {
  const cookie = cleanCookie(rawCookie)
  if (!cookie) throw new Error('登录凭据为空')

  setLegacyCookie(cookie)
  const { profile } = await fetchLoginStatus(cookie)
  if (!profile) throw new Error('登录状态校验失败，请重试')

  const extra = await enrichFromUserDetail(profile.userId, cookie)
  const account: NeteaseAccount = {
    userId: profile.userId,
    nickname: extra.nickname || profile.nickname || fallback?.nickname || '网易云用户',
    avatarUrl: extra.avatarUrl || profile.avatarUrl || fallback?.avatarUrl || '',
    cookie,
    vipType: extra.vipType || 0,
    level: extra.level || 0,
    signature: extra.signature,
    lastLoginAt: Date.now()
  }
  upsertAccount(account)
  return account
}

/** 兼容旧调用：保存裸 cookie（尽量补全资料） */
export async function saveLoginCookie(rawCookie: string): Promise<NeteaseAccount | null> {
  try {
    return await completeQrLogin(rawCookie)
  } catch (e) {
    console.warn('[netease] 保存登录态失败', e)
    return null
  }
}

export async function logoutNetease(userId?: number): Promise<void> {
  const target = userId ? getAccounts().find((a) => a.userId === userId) : getActiveAccount()
  if (target) {
    try {
      await withCookie('/logout', { timestamp: Date.now() }, target.cookie)
    } catch {
      /* 接口失败也清除本地 */
    }
    removeAccount(target.userId)
    return
  }
  try {
    await withCookie('/logout', { timestamp: Date.now() }, getLoginCookie())
  } catch {
    /* ignore */
  }
  setLegacyCookie('')
  window.dispatchEvent(new CustomEvent('netease:account-changed', { detail: null }))
}

/** 刷新当前账号资料（进入我的页面时调用） */
export async function refreshActiveAccount(): Promise<NeteaseAccount | null> {
  const active = getActiveAccount()
  if (!active) return null
  const { profile } = await fetchLoginStatus(active.cookie)
  if (!profile) {
    // cookie 失效：保留账号记录但标记？直接移除当前账号更符合预期
    return null
  }
  const extra = await enrichFromUserDetail(profile.userId, active.cookie)
  const next: NeteaseAccount = {
    ...active,
    nickname: extra.nickname || profile.nickname || active.nickname,
    avatarUrl: extra.avatarUrl || profile.avatarUrl || active.avatarUrl,
    vipType: extra.vipType ?? active.vipType,
    level: extra.level ?? active.level,
    signature: extra.signature ?? active.signature
  }
  const accounts = getAccounts().map((a) => (a.userId === next.userId ? next : a))
  saveAccounts(accounts)
  return next
}

/** 启动时迁移 1.5.x 的单 cookie 账号 */
export async function migrateLegacyAccount(): Promise<void> {
  if (getAccounts().length) return
  const legacy = cleanCookie(localStorage.getItem(LEGACY_COOKIE_KEY))
  if (!legacy) return
  try {
    const { profile } = await fetchLoginStatus(legacy)
    if (!profile) return
    const extra = await enrichFromUserDetail(profile.userId, legacy)
    upsertAccount({
      userId: profile.userId,
      nickname: extra.nickname || profile.nickname,
      avatarUrl: extra.avatarUrl || profile.avatarUrl,
      cookie: legacy,
      vipType: extra.vipType || 0,
      level: extra.level || 0,
      signature: extra.signature,
      lastLoginAt: Date.now()
    })
  } catch {
    /* 迁移失败不阻塞启动 */
  }
}
