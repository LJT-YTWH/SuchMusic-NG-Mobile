import request from '../../utils/request'

/**
 * 移动端网易云业务接口（1.6.0 补齐）
 *
 * 与 PC 版 neteaseService 对齐：每日推荐、推荐歌单、热搜、用户歌单、
 * 歌曲直链、歌曲详情、歌手 / 专辑详情。所有请求经 utils/request 自动附带登录 Cookie。
 */

export interface WyArtistRef {
  id?: number
  name?: string
}

export interface WyAlbumRef {
  id?: number
  name?: string
  picUrl?: string
}

/** 网易云原始歌曲结构（search / playlist / recommend 通用） */
export interface WySong {
  id: number
  name: string
  ar?: WyArtistRef[]
  al?: WyAlbumRef
  dt?: number
  fee?: number
  mv?: number
  alia?: string[]
  tns?: string[]
  pop?: number
}

export interface WyPlaylistSummary {
  id: number
  name: string
  cover: string
  trackCount: number
  playCount?: number
  description?: string
  creator?: string
}

export interface WyHotSearch {
  searchWord: string
  score?: number
  content?: string
}

const now = (): number => Date.now()

// ==================== 本地缓存 ====================
// 网易云网关延迟波动很大（实测冷请求可达 10s+），首屏接口必须做本地缓存：
// 有缓存时同步返回，页面立即可渲染；过期后在后台刷新，避免每次启动都空屏等待。
const CACHE_PREFIX = 'such.cache.v1.'

interface CacheBox<T> {
  at: number
  value: T
}

function readCache<T>(key: string, ttlMs: number): T | null {
  try {
    const raw = localStorage.getItem(CACHE_PREFIX + key)
    if (!raw) return null
    const box = JSON.parse(raw) as CacheBox<T>
    if (!box || typeof box.at !== 'number') return null
    if (Date.now() - box.at > ttlMs) return null
    return box.value
  } catch {
    return null
  }
}

function writeCache<T>(key: string, value: T): void {
  try {
    localStorage.setItem(CACHE_PREFIX + key, JSON.stringify({ at: Date.now(), value }))
  } catch {
    // 空间不足时静默失败，不影响主流程
  }
}

export function clearNeteaseCache(): void {
  try {
    for (const key of Object.keys(localStorage)) {
      if (key.startsWith(CACHE_PREFIX)) localStorage.removeItem(key)
    }
  } catch {
    // ignore
  }
}

/** 每日推荐（未登录也会返回匿名推荐） */
export async function fetchDailySongs(force = false): Promise<WySong[]> {
  const key = 'daily'
  const cached = force ? null : readCache<WySong[]>(key, 2 * 60 * 60 * 1000)
  if (cached?.length) return cached
  try {
    const data = await request<{ code: number; data?: { dailySongs?: WySong[] } }>(
      '/recommend/songs',
      { timestamp: now() }
    )
    const list = data?.data?.dailySongs || []
    if (list.length) writeCache(key, list)
    return list
  } catch (e) {
    console.warn('[netease] 每日推荐获取失败', e)
    return []
  }
}

/** 推荐歌单：登录后优先「专属推荐」，失败回退公开推荐 */
export async function fetchRecommendPlaylists(limit = 12, force = false): Promise<WyPlaylistSummary[]> {
  const cacheKey = `recommend-playlists:${limit}`
  const cached = force ? null : readCache<WyPlaylistSummary[]>(cacheKey, 45 * 60 * 1000)
  if (cached?.length) return cached
  const toSummary = (raw: Record<string, unknown>): WyPlaylistSummary => ({
    id: Number(raw.id) || 0,
    name: String(raw.name || '未命名歌单'),
    cover: String(raw.picUrl || raw.coverImgUrl || ''),
    trackCount: Number(raw.trackCount || 0),
    playCount: Number(raw.playCount || 0),
    description: String(raw.copywriter || raw.description || ''),
    creator: String((raw.creator as { nickname?: string })?.nickname || '')
  })

  try {
    const data = await request<{ code: number; recommend?: Record<string, unknown>[] }>(
      '/recommend/resource',
      { timestamp: now() }
    )
    if (Array.isArray(data?.recommend) && data.recommend.length) {
      const list = data.recommend.slice(0, limit).map(toSummary)
      writeCache(cacheKey, list)
      return list
    }
  } catch {
    /* 未登录或接口异常时回退 */
  }

  try {
    const data = await request<{ code: number; result?: Record<string, unknown>[] }>(
      '/personalized',
      { limit, timestamp: now() }
    )
    const list = (data?.result || []).slice(0, limit).map(toSummary)
    if (list.length) writeCache(cacheKey, list)
    return list
  } catch {
    return []
  }
}

/** 热搜榜 */
export async function fetchHotSearches(force = false): Promise<WyHotSearch[]> {
  const cacheKey = 'hot-searches'
  const cached = force ? null : readCache<WyHotSearch[]>(cacheKey, 30 * 60 * 1000)
  if (cached?.length) return cached
  try {
    const data = await request<{ code: number; data?: { searchWord?: string; score?: number; content?: string }[] }>(
      '/search/hot/detail',
      { timestamp: now() }
    )
    const list = (data?.data || [])
      .filter((item) => !!item.searchWord)
      .map((item) => ({
        searchWord: String(item.searchWord),
        score: Number(item.score || 0),
        content: String(item.content || '')
      }))
    if (list.length) writeCache(cacheKey, list)
    return list
  } catch {
    return []
  }
}

/** 用户歌单（需要登录） */
export async function fetchUserPlaylists(uid: number | string): Promise<WyPlaylistSummary[]> {
  const cacheKey = `user-playlists:${uid}`
  const cached = readCache<WyPlaylistSummary[]>(cacheKey, 5 * 60 * 1000)
  if (cached?.length) return cached
  try {
    const data = await request<{ code: number; playlist?: Record<string, unknown>[] }>(
      '/user/playlist',
      { uid, limit: 100, timestamp: now() }
    )
    const list = (data?.playlist || []).map((raw) => ({
      id: Number(raw.id) || 0,
      name: String(raw.name || '未命名歌单'),
      cover: String(raw.coverImgUrl || ''),
      trackCount: Number(raw.trackCount || 0),
      playCount: Number(raw.playCount || 0),
      description: String(raw.description || ''),
      creator: String((raw.creator as { nickname?: string })?.nickname || '')
    }))
    if (list.length) writeCache(cacheKey, list)
    return list
  } catch {
    return []
  }
}

/** 歌曲直链（/song/url/v1），level 支持 standard / higher / exhigh / lossless */
export async function fetchSongUrl(id: number | string, level = 'exhigh'): Promise<string | null> {
  try {
    const data = await request<{ code: number; data?: { url?: string | null; code?: number }[] }>(
      '/song/url/v1',
      { id, level, timestamp: now() }
    )
    const first = data?.data?.[0]
    return first?.url || null
  } catch (e) {
    console.warn('[netease] 获取播放地址失败', e)
    return null
  }
}

/** 歌曲详情（补全封面 / 时长 / 歌手） */
export async function fetchSongDetail(ids: Array<number | string>): Promise<WySong[]> {
  try {
    const data = await request<{ code: number; songs?: WySong[] }>('/song/detail', {
      ids: ids.join(','),
      timestamp: now()
    })
    return data?.songs || []
  } catch {
    return []
  }
}

export interface WyArtistDetail {
  id: number
  name: string
  avatar: string
  briefDesc?: string
  albumSize?: number
  musicSize?: number
  mvSize?: number
  followed?: boolean
}

export async function fetchArtistDetail(id: number | string): Promise<WyArtistDetail | null> {
  try {
    const data = await request<{
      code: number
      data?: {
        artist?: {
          id: number
          name: string
          avatar?: string
          briefDesc?: string
          albumSize?: number
          musicSize?: number
          mvSize?: number
          followed?: boolean
        }
      }
    }>('/artist/detail', { id, timestamp: now() })
    const artist = data?.data?.artist
    if (!artist) return null
    return {
      id: artist.id,
      name: artist.name,
      avatar: artist.avatar || '',
      briefDesc: artist.briefDesc || '',
      albumSize: artist.albumSize,
      musicSize: artist.musicSize,
      mvSize: artist.mvSize,
      followed: artist.followed
    }
  } catch {
    return null
  }
}

/** 歌手热门 50 首 */
export async function fetchArtistSongs(id: number | string): Promise<WySong[]> {
  try {
    const data = await request<{ code: number; songs?: WySong[] }>('/artist/top/song', {
      id,
      timestamp: now()
    })
    return data?.songs || []
  } catch {
    return []
  }
}

export interface WyAlbumSummary {
  id: number
  name: string
  cover: string
  publishTime?: number
  size?: number
}

/** 歌手专辑 */
export async function fetchArtistAlbums(id: number | string, limit = 30): Promise<WyAlbumSummary[]> {
  try {
    const data = await request<{
      code: number
      hotAlbums?: { id: number; name: string; picUrl?: string; publishTime?: number; size?: number }[]
    }>('/artist/album', { id, limit, timestamp: now() })
    return (data?.hotAlbums || []).map((a) => ({
      id: a.id,
      name: a.name,
      cover: a.picUrl || '',
      publishTime: a.publishTime,
      size: a.size
    }))
  } catch {
    return []
  }
}

export interface WyAlbumDetail {
  id: number
  name: string
  cover: string
  description?: string
  publishTime?: number
  artist?: string
  songs: WySong[]
}

export async function fetchAlbumDetail(id: number | string): Promise<WyAlbumDetail | null> {
  try {
    const data = await request<{
      code: number
      album?: {
        id: number
        name: string
        picUrl?: string
        description?: string
        publishTime?: number
        artist?: { name?: string }
      }
      songs?: WySong[]
    }>('/album', { id, timestamp: now() })
    if (!data?.album) return null
    return {
      id: data.album.id,
      name: data.album.name,
      cover: data.album.picUrl || '',
      description: data.album.description || '',
      publishTime: data.album.publishTime,
      artist: data.album.artist?.name || '',
      songs: data.songs || []
    }
  } catch {
    return null
  }
}

export interface WyPlaylistDetailFull {
  id: number
  name: string
  cover: string
  description: string
  trackCount: number
  playCount: number
  creator: string
  creatorAvatar: string
  tracks: WySong[]
}

/** 登录用户信息（含 VIP / 等级），用于我的页面 */
export interface WyAccountProfile {
  userId: number
  nickname: string
  avatarUrl: string
  backgroundUrl?: string
  signature?: string
  vipType?: number
  level?: number
  follows?: number
  followeds?: number
  playlistCount?: number
  createTime?: number
}

export async function fetchAccountDetail(uid: number | string): Promise<WyAccountProfile | null> {
  try {
    const data = await request<{
      code: number
      level?: number
      profile?: {
        userId: number
        nickname: string
        avatarUrl?: string
        backgroundUrl?: string
        signature?: string
        vipType?: number
        follows?: number
        followeds?: number
        playlistCount?: number
        createTime?: number
      }
    }>('/user/detail', { uid, timestamp: now() })
    const p = data?.profile
    if (!p) return null
    return {
      userId: p.userId,
      nickname: p.nickname,
      avatarUrl: p.avatarUrl || '',
      backgroundUrl: p.backgroundUrl || '',
      signature: p.signature || '',
      vipType: p.vipType || 0,
      level: data.level || 0,
      follows: p.follows,
      followeds: p.followeds,
      playlistCount: p.playlistCount,
      createTime: p.createTime
    }
  } catch {
    return null
  }
}
