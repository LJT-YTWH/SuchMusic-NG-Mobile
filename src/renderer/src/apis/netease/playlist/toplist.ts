import request from '../../../utils/request'

const CACHE_KEY = 'such.cache.v1.toplists'

// 排行榜接口：获取各类榜单列表
export interface ToplistItem {
  id: number
  name: string
  coverImgUrl: string
  playCount: number
  updateFrequency?: string
  description?: string
}

export interface ToplistResponse {
  code: number
  list: ToplistItem[]
}

// 从后端接口获取排行榜列表
export async function fetchToplists(force = false): Promise<ToplistItem[]> {
  if (!force) {
    try {
      const raw = localStorage.getItem(CACHE_KEY)
      if (raw) {
        const box = JSON.parse(raw) as { at: number; value: ToplistItem[] }
        if (box && Date.now() - box.at < 30 * 60 * 1000 && box.value?.length) return box.value
      }
    } catch {
      /* ignore */
    }
  }
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const data = await request<ToplistResponse>('/toplist')
      if (!data || !Array.isArray(data.list)) return []
      try {
        localStorage.setItem(CACHE_KEY, JSON.stringify({ at: Date.now(), value: data.list }))
      } catch {
        /* ignore */
      }
      return data.list
    } catch (error) {
      if (attempt === 0) {
        await new Promise((r) => setTimeout(r, 500))
        continue
      }
      console.error('[Toplist] 获取排行榜数据失败', error)
    }
  }
  return []
}

