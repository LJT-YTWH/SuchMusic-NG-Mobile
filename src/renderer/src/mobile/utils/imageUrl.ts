/**
 * 封面图片地址优化（1.6.2）
 *
 * 网易云 CDN（*.music.126.net）支持 ?param=<W>y<H> 即时缩放。
 * 列表/卡片/封面流实际显示尺寸通常只有几十到几百 CSS 像素，
 * 直接加载原图（常常 1000×1000 以上）会带来多余的下载、解码、GPU 纹理内存与转屏重栅格化开销。
 *
 * 这里按「显示尺寸 × DPR」向上取整到常用档位，请求刚好够用的图片：
 * 视觉清晰度与原图在对应显示尺寸下一致，但解码内存和纹理占用大幅下降。
 * 非网易域名、本地文件（capacitor:// / http://localhost/_capacitor_file_）、data:/blob: 原样返回。
 */

const NETEASE_IMG_RE = /^https?:\/\/[^/]*music\.126\.net\//i

export const COVER_SIZE_BUCKETS = [64, 96, 128, 160, 200, 256, 320, 400, 512, 640, 768, 1024]

export function isPerfLiteNow(): boolean {
  try {
    return document.documentElement.dataset.perf === 'lite'
  } catch {
    return false
  }
}

export function coverSizeBucket(px: number): number {
  const v = Math.max(32, Math.ceil(px))
  for (const b of COVER_SIZE_BUCKETS) {
    if (b >= v) return b
  }
  return 1024
}

function setNeteaseParam(url: string, px: number): string {
  const size = coverSizeBucket(px)
  const hashIdx = url.indexOf('#')
  const hash = hashIdx >= 0 ? url.slice(hashIdx) : ''
  const noHash = hashIdx >= 0 ? url.slice(0, hashIdx) : url
  const qIdx = noHash.indexOf('?')
  const base = qIdx >= 0 ? noHash.slice(0, qIdx) : noHash
  const query = qIdx >= 0 ? noHash.slice(qIdx + 1) : ''
  const parts = query ? query.split('&') : []
  const rest = parts.filter((p) => p && !/^param=/i.test(p))
  rest.push(`param=${size}y${size}`)
  return `${base}?${rest.join('&')}${hash}`
}

/** 按物理像素目标请求合适分辨率的封面 */
export function coverUrlAtPx(url: string | undefined | null, physicalPx: number): string {
  const src = url || ''
  if (!src || !NETEASE_IMG_RE.test(src)) return src
  let target = physicalPx
  // 省电轻量模式：进一步压小封面，减少解码与显存占用
  if (isPerfLiteNow()) target = Math.min(target, 256)
  return setNeteaseParam(src, target)
}

/** 按显示尺寸请求合适分辨率的封面（CSS 像素） */
export function coverUrlFor(url: string | undefined | null, cssSize: number): string {
  const src = url || ''
  if (!src || !NETEASE_IMG_RE.test(src)) return src
  const dpr = (typeof window !== 'undefined' && window.devicePixelRatio) || 2
  return coverUrlAtPx(src, cssSize * Math.min(dpr, 3))
}

/** 用于背景毛玻璃的极小封面（浏览器放大后天然柔化，无需 backdrop-filter 逐帧采样） */
export function blurCoverUrl(url: string | undefined | null): string {
  const src = url || ''
  if (!src || !NETEASE_IMG_RE.test(src)) return src
  return setNeteaseParam(src, isPerfLiteNow() ? 32 : 64)
}

/**
 * 播放页背景专用封面：省电轻量模式保留 256px 源图 + CSS 一次性高斯模糊。
 * 32px 小图直接铺满并关掉 filter 会放大成色块，观感很差；
 * 256px 只比小图多几十 KB 解码/显存，但配合静态合成层缓存的 blur，观感与毛玻璃一致。
 */
export function playerBgCoverUrl(url: string | undefined | null): string {
  const src = url || ''
  if (!src || !NETEASE_IMG_RE.test(src)) return src
  return setNeteaseParam(src, isPerfLiteNow() ? 256 : 64)
}
