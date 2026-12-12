import { reactive } from 'vue'
import { usePlayerStore } from '../../stores/playerStore'
import { webAudioEngine } from '../../audio/audio-engine'
import './tv.css'

/**
 * 安卓电视 / 电视盒子遥控器支持（1.6.0 重写）
 *
 * 重写要点（对照 1.5.x 的问题）：
 * 1. 不再在每次按键时全量扫描 DOM：可点击容器由 MutationObserver 增量打标，
 *    候选列表按 250ms 缓存，遥控器连按不再掉帧。
 * 2. 明确「顶层」概念：播放页 / 弹窗 / 弹层都带 data-tv-layer，
 *    方向键只在最上层内移动，不会跑到被遮住的底栏上。
 * 3. 焦点框改为 transform + box-shadow，不触发布局；自动滚动按可视区 12%~88% 的安全带计算。
 * 4. 补全按键：方向键 / OK / 返回 / 菜单 / 频道加减 / 数字直达 / 媒体键。
 * 5. 路由切换、弹层打开后自动落焦，永远有可见焦点。
 */

type Direction = 'up' | 'down' | 'left' | 'right'
type MediaAction = 'toggle' | 'play' | 'pause' | 'next' | 'prev'
export type TvModeSetting = 'auto' | 'on' | 'off'

interface Candidate {
  el: HTMLElement
  rect: DOMRect
}

const ARROW_DIR: Record<string, Direction> = {
  ArrowUp: 'up',
  ArrowDown: 'down',
  ArrowLeft: 'left',
  ArrowRight: 'right'
}

const BASE_SELECTOR = [
  'button:not([disabled])',
  'a[href]',
  '[role="button"]:not([aria-disabled="true"])',
  '[role="switch"]:not([aria-disabled="true"])',
  '[role="tab"]:not([aria-disabled="true"])',
  '[role="slider"]',
  'input:not([disabled]):not([type="hidden"])',
  'select:not([disabled])',
  'textarea:not([disabled])',
  '[contenteditable="true"]',
  '[data-tv-focusable]',
  '[data-tv-initial]'
].join(',')

const CLICKABLE_SCAN = 'div,li,span,label,section,article,header,footer'
const INTERACTIVE_SELF =
  'button,a[href],input,select,textarea,[role="button"],[role="switch"],[role="tab"],[data-tv-focusable],[data-tv-initial]'

const MAX_COVER_RATIO = 0.62
const CACHE_TTL = 260

let enabled = false
let installed = false
let modeSetting: TvModeSetting = 'auto'
let observer: MutationObserver | null = null
let cache: HTMLElement[] = []
let cacheRoot: Element | Document | null = null
let cacheAt = 0
let lastMoveAt = 0
let focusedEl: HTMLElement | null = null

/** 供布局层订阅：电视模式是否生效 */
export const tvState = reactive({ active: false, setting: 'auto' as TvModeSetting })

// ==================== 环境与开关 ====================

export function isTvMode(): boolean {
  return enabled
}

/**
 * 电视环境判定：
 * 1. 原生注入 SuchTvInfo.isTv()，最可靠
 * 2. UA 关键字
 * 3. Android + 无触摸 + 大屏
 */
export function detectTvDevice(): boolean {
  try {
    const native = (window as unknown as { SuchTvInfo?: { isTv?: () => boolean } }).SuchTvInfo
    if (native && typeof native.isTv === 'function') return native.isTv() === true
  } catch {
    /* ignore */
  }

  const ua = navigator.userAgent || ''
  if (
    /(Android\s?TV|Google\s?TV|GoogleTV|AFT[A-Z0-9]{2,}|BRAVIA|SmartTV|SMART-TV|AndroidTV|TV\sBuild|HUAWEI.?TV)/i.test(
      ua
    )
  ) {
    return true
  }
  if (/Android/i.test(ua) && navigator.maxTouchPoints === 0) {
    const shortSide = Math.min(screen.width, screen.height)
    if (shortSide >= 600) return true
  }
  return false
}

/** 设置里的电视模式切换：auto 识别设备，on 强制，off 关闭 */
export function applyTvMode(setting: TvModeSetting): void {
  modeSetting = setting
  tvState.setting = setting
  const active = setting === 'on' || (setting === 'auto' && detectTvDevice())
  setTvEnabled(active)
}

function setTvEnabled(active: boolean): void {
  if (enabled === active) {
    if (active) ensureInstalled()
    return
  }
  enabled = active
  tvState.active = active
  // 通知原生层：强制电视模式下也要统一转发遥控器按键（不依赖系统是否识别为 Android TV）
  try {
    ;(window as unknown as { SuchTvInfo?: { setTvMode?: (on: boolean) => void } }).SuchTvInfo?.setTvMode?.(
      active
    )
  } catch {
    /* ignore */
  }
  document.documentElement.classList.toggle('tv-mode', active)
  if (active) {
    ensureInstalled()
    // 布局切换后重新落焦
    window.setTimeout(() => focusTvInitial(), 260)
  } else {
    clearFocusRing()
  }
}

// ==================== 可点击容器增量标注 ====================

function hasVueClick(el: HTMLElement): boolean {
  // Vue 3.5 把事件缓存挂在 Symbol(_vei) 上，旧写法 el._vei 取不到；
  // 这里同时兼容字符串属性和 Symbol，生产构建下也能正确识别可点容器。
  let vei = (el as unknown as { _vei?: Record<string, unknown> })._vei
  if (!vei) {
    for (const sym of Object.getOwnPropertySymbols(el)) {
      if (String(sym) === 'Symbol(_vei)') {
        vei = (el as unknown as Record<symbol, Record<string, unknown>>)[sym]
        break
      }
    }
  }
  return !!vei && (!!vei.onClick || !!vei.onclick)
}

function annotate(root: ParentNode): void {
  if (!root || !('querySelectorAll' in root)) return
  const nodes = root.querySelectorAll<HTMLElement>(CLICKABLE_SCAN)
  for (const el of nodes) {
    if (el.hasAttribute('data-tv-focusable') || el.hasAttribute('data-tv-no-focus')) continue
    if (el.matches(INTERACTIVE_SELF)) continue
    if (el.closest('[data-tv-no-focus]')) continue
    if (!hasVueClick(el)) continue
    el.setAttribute('data-tv-focusable', '')
    if (!el.hasAttribute('tabindex')) el.tabIndex = -1
  }
}

function watchDom(): void {
  if (observer || typeof MutationObserver === 'undefined') return
  observer = new MutationObserver((records) => {
    let changed = false
    let layerChanged = false
    for (const record of records) {
      if (record.type === 'childList' && (record.addedNodes.length || record.removedNodes.length)) {
        changed = true
        record.addedNodes.forEach((node) => {
          if (node.nodeType !== 1) return
          const el = node as HTMLElement
          if (el.matches?.('[data-tv-layer]') || el.querySelector?.('[data-tv-layer]')) layerChanged = true
          annotate(el)
        })
        record.removedNodes.forEach((node) => {
          if (node.nodeType !== 1) return
          const el = node as HTMLElement
          if (el.matches?.('[data-tv-layer]') || el.querySelector?.('[data-tv-layer]')) layerChanged = true
        })
      } else if (record.type === 'attributes') {
        changed = true
      }
    }
    if (changed) {
      cache = []
      cacheAt = 0
    }
    // 弹窗 / 弹层 / 播放页出现或消失：把焦点迁移到新的顶层，避免遥控器按到被遮住的旧元素
    if (layerChanged) {
      cache = []
      cacheAt = 0
      window.setTimeout(() => focusTvInitial(30), 40)
      // 播放页 / 弹层有 300~600ms 入场动画，动画期间可能还不可见；
      // 动画结束后再落一次焦，保证一打开就能看到焦点框。
      window.setTimeout(() => focusTvInitial(30), 620)
    }
  })
  observer.observe(document.body, {
    childList: true,
    subtree: true,
    attributes: true,
    attributeFilter: ['class', 'style', 'hidden', 'aria-hidden', 'disabled']
  })
}

// ==================== 顶层与可见性 ====================

function isBasicVisible(el: Element): boolean {
  if (!(el instanceof HTMLElement)) return false
  if (!el.isConnected) return false
  if (el.getClientRects().length === 0) return false
  const check = (el as HTMLElement & { checkVisibility?: (o?: object) => boolean }).checkVisibility
  if (typeof check === 'function') {
    return check.call(el, { checkOpacity: true, checkVisibilityCSS: true })
  }
  const cs = getComputedStyle(el)
  return cs.display !== 'none' && cs.visibility !== 'hidden' && parseFloat(cs.opacity) > 0.04
}

/** 当前真正可交互的顶层：最高 z-index 的 data-tv-layer，否则整页 */
function getTopLayer(): HTMLElement | Document {
  const layers = Array.from(document.querySelectorAll<HTMLElement>('[data-tv-layer]')).filter(
    (el) => isBasicVisible(el) && getComputedStyle(el).pointerEvents !== 'none'
  )
  if (!layers.length) return document
  let best: HTMLElement = layers[0]
  let bestZ = -Infinity
  for (const el of layers) {
    const z = parseInt(getComputedStyle(el).zIndex || '0', 10)
    if (z >= bestZ) {
      best = el
      bestZ = z
    }
  }
  return best
}

function collectCandidates(root: Element | Document): HTMLElement[] {
  const vw = window.innerWidth
  const vh = window.innerHeight
  const maxArea = vw * vh * MAX_COVER_RATIO
  const out: HTMLElement[] = []
  const seen = new Set<HTMLElement>()

  const push = (el: HTMLElement): void => {
    if (seen.has(el)) return
    seen.add(el)
    if (el.closest('[aria-hidden="true"]')) return
    const rect = el.getBoundingClientRect()
    if (rect.width < 6 || rect.height < 6) return
    if (rect.right <= 0 || rect.bottom <= 0 || rect.left >= vw || rect.top >= vh) return
    // 显式标记的大卡片（每日推荐 / 首页 Hero）允许占更大面积；普通可点容器仍限制，
    // 避免整页遮罩层被当成焦点目标。
    const limit = el.getAttribute('data-tv-focusable') === 'card' ? vw * vh * 0.92 : maxArea
    if (rect.width * rect.height > limit) return
    if (!isBasicVisible(el)) return
    out.push(el)
  }

  root.querySelectorAll<HTMLElement>(BASE_SELECTOR).forEach(push)
  // 只去掉“表单外壳”：例如搜索框外壳包着 input，外壳与 input 同为候选时，
  // 遥控器向右会误落到外壳上。列表行/卡片即使内部有播放按钮也必须保留，
  // 否则用户无法把焦点落在整行上。
  return out.filter((el) => {
    if (el.getAttribute('data-tv-focusable') === 'card') return true
    if (el.matches('button,a[href],input,select,textarea')) return true
    if (el.querySelector('input:not([type="hidden"]),textarea,select')) return false
    return true
  })
}

function getCandidates(): Candidate[] {
  const root = getTopLayer()
  const now = performance.now()
  if (root !== cacheRoot || now - cacheAt > CACHE_TTL || !cache.length) {
    annotate(root)
    cache = collectCandidates(root)
    cacheRoot = root
    cacheAt = now
  }
  // rect 每次都重新读：滚动 / 动效后位置会变
  return cache.map((el) => ({ el, rect: el.getBoundingClientRect() }))
}

// ==================== 几何打分 ====================

function center(rect: DOMRect): { x: number; y: number } {
  return { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 }
}

function scoreTargets(current: DOMRect, candidates: Candidate[], dir: Direction) {
  const cur = center(current)
  const vertical = dir === 'down' || dir === 'up'
  const scored: Array<Candidate & { score: number }> = []

  for (const c of candidates) {
    if (
      c.rect.width === current.width &&
      c.rect.height === current.height &&
      c.rect.left === current.left &&
      c.rect.top === current.top
    ) {
      continue
    }
    const mid = center(c.rect)
    let primary = 0
    let perp = 0
    let misaligned = false

    if (vertical) {
      const forward = dir === 'down' ? mid.y > cur.y + 1 : mid.y < cur.y - 1
      if (!forward) continue
      primary = dir === 'down' ? c.rect.top - current.bottom : current.top - c.rect.bottom
      perp = Math.abs(mid.x - cur.x)
      misaligned = c.rect.right <= current.left || c.rect.left >= current.right
    } else {
      const forward = dir === 'right' ? mid.x > cur.x + 1 : mid.x < cur.x - 1
      if (!forward) continue
      primary = dir === 'right' ? c.rect.left - current.right : current.left - c.rect.right
      perp = Math.abs(mid.y - cur.y)
      misaligned = c.rect.bottom <= current.top || c.rect.top >= current.bottom
    }

    // 电视九宫格：同排/同列优先，跨排罚分高于普通偏移
    const score = Math.max(0, primary) + perp * (vertical ? 1.15 : 1.6) + (misaligned ? 320 : 0)
    scored.push({ ...c, score })
  }

  scored.sort((a, b) => a.score - b.score)
  return scored
}

// ==================== 焦点 ====================

function clearFocusRing(): void {
  if (focusedEl) {
    focusedEl.classList.remove('tv-focused')
    delete focusedEl.dataset.tvFocused
    focusedEl = null
  }
}

function applyFocusRing(el: HTMLElement): void {
  if (focusedEl === el) return
  clearFocusRing()
  focusedEl = el
  el.classList.add('tv-focused')
  el.dataset.tvFocused = 'true'
}

/** 保证焦点元素在滚动容器 12%~88% 的安全带内 */
function revealInScroller(el: HTMLElement): void {
  const rect = el.getBoundingClientRect()
  let node: HTMLElement | null = el.parentElement
  while (node && node !== document.body) {
    const cs = getComputedStyle(node)
    const ox = cs.overflowX
    if ((ox === 'auto' || ox === 'scroll') && node.scrollWidth > node.clientWidth + 4) {
      // 首页黑胶仪表盘 / 横向歌单轨道：焦点移出可视区时整块横向滚动
      const box = node.getBoundingClientRect()
      const leftBand = box.left + box.width * 0.12
      const rightBand = box.left + box.width * 0.88
      if (rect.left < leftBand) node.scrollBy({ left: rect.left - leftBand, behavior: 'smooth' })
      else if (rect.right > rightBand)
        node.scrollBy({ left: rect.right - rightBand, behavior: 'smooth' })
      return
    }
    const oy = cs.overflowY
    if ((oy === 'auto' || oy === 'scroll') && node.scrollHeight > node.clientHeight + 4) {
      const box = node.getBoundingClientRect()
      const topBand = box.top + box.height * 0.14
      const bottomBand = box.top + box.height * 0.86
      if (rect.top < topBand) node.scrollBy({ top: rect.top - topBand, behavior: 'smooth' })
      else if (rect.bottom > bottomBand) node.scrollBy({ top: rect.bottom - bottomBand, behavior: 'smooth' })
      return
    }
    node = node.parentElement
  }
  const main = document.querySelector<HTMLElement>('.mp-scroll')
  if (main && main.scrollHeight > main.clientHeight + 4) {
    const box = main.getBoundingClientRect()
    if (rect.top < box.top + 40) main.scrollBy({ top: rect.top - box.top - 40, behavior: 'smooth' })
    else if (rect.bottom > box.bottom - 40) main.scrollBy({ top: rect.bottom - box.bottom + 40, behavior: 'smooth' })
  }
}

function focusTarget(el: HTMLElement): void {
  if (!el.isConnected) return
  if (!el.hasAttribute('tabindex') && el.tabIndex < 0) el.tabIndex = -1
  el.focus({ preventScroll: true })
  applyFocusRing(el)
  revealInScroller(el)
}

function focusFirst(): void {
  const candidates = getCandidates()
  if (!candidates.length) return
  const preferred =
    candidates.find((c) => c.el.hasAttribute('data-tv-initial')) ||
    candidates.find((c) => c.el.matches('.tvr-item.active, .lsd-item.active, .dd-nav-item.active, .fd-item.active')) ||
    candidates
      .slice()
      .sort((a, b) => a.rect.top - b.rect.top || a.rect.left - b.rect.left)
      .find((c) => c.el.closest('.mp-scroll, .mobile-content') || c.el.closest('[data-tv-layer]')) ||
    candidates[0]
  focusTarget(preferred.el)
}

/** 路由/弹层变化后重新落焦（由布局层调用） */
export function focusTvInitial(delay = 60): void {
  if (!enabled) return
  window.setTimeout(() => {
    const active = document.activeElement as HTMLElement | null
    const top = getTopLayer()
    const activeInTop =
      active && active !== document.body && (top === document || top.contains(active))
    if (activeInTop && active.getClientRects().length) {
      applyFocusRing(active)
      return
    }
    focusFirst()
  }, delay)
}

export function focusTvAny(selectors: string[], delay = 120): void {
  if (!enabled) return
  window.setTimeout(() => {
    for (const sel of selectors) {
      const el = document.querySelector<HTMLElement>(sel)
      if (el && el.getClientRects().length) {
        focusTarget(el)
        return
      }
    }
  }, delay)
}

export function notifyTvRouteChange(): void {
  if (!enabled) return
  cache = []
  cacheAt = 0
  // 路由切换必须重新落焦：旧页面的焦点即使还在 DOM 里也不应该继续亮着
  window.setTimeout(() => {
    const active = document.activeElement as HTMLElement | null
    if (active && active !== document.body) active.blur()
    clearFocusRing()
    focusFirst()
  }, 300)
  // 异步路由 / 过渡结束后再检查一次：如果焦点还停在侧栏，而新页面有明确的
  // 初始焦点（搜索源、设置返回键等），把焦点送进内容区。
  window.setTimeout(() => {
    const active = document.activeElement as HTMLElement | null
    const preferred = document.querySelector<HTMLElement>('[data-tv-initial]')
    if (
      preferred &&
      !preferred.closest('.tvr-sidebar, .lsd') &&
      preferred.getClientRects().length &&
      active !== preferred
    ) {
      // 路由刚切换时，无论焦点暂时落在侧栏、搜索框还是分段控件上，
      // 都回到页面声明的初始焦点，保证每次进页面第一下方向键是可预期的。
      focusTarget(preferred)
    }
  }, 680)
}

// ==================== 按键 ====================

function isEditable(el: Element | null): boolean {
  if (!el) return false
  if (el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement) return true
  if (el instanceof HTMLSelectElement) return true
  return (el as HTMLElement).isContentEditable === true
}

function isMultilineEditable(el: Element | null): boolean {
  if (!el) return false
  if (el instanceof HTMLTextAreaElement) return true
  return (el as HTMLElement).isContentEditable === true
}

function isSlider(el: Element | null): boolean {
  return !!el && el instanceof HTMLElement && el.matches('[role="slider"], .n-slider')
}

function isNativeControl(el: HTMLElement): boolean {
  return (
    el instanceof HTMLButtonElement ||
    el instanceof HTMLAnchorElement ||
    el instanceof HTMLInputElement ||
    el instanceof HTMLTextAreaElement ||
    el instanceof HTMLSelectElement
  )
}

function activate(el: HTMLElement): void {
  if (isNativeControl(el)) return
  const inner = el.querySelector<HTMLElement>(
    'button:not([disabled]), [role="switch"], input, select, textarea, a[href]'
  )
  if (inner && inner !== el) {
    inner.click()
    return
  }
  el.click()
}

function moveFocus(dir: Direction): void {
  const now = performance.now()
  if (now - lastMoveAt < 40) return
  lastMoveAt = now

  const candidates = getCandidates()
  if (!candidates.length) return

  const active = document.activeElement as HTMLElement | null
  let current: Candidate | null = candidates.find((c) => c.el === active) ?? null
  if (!current && active && active !== document.body && active !== document.documentElement) {
    const rect = active.getBoundingClientRect()
    if (rect.width > 0 && rect.height > 0) current = { el: active, rect }
  }
  if (!current) {
    focusFirst()
    return
  }

  // 电视两栏导航：焦点在侧栏时，上下只在侧栏内移动、右进内容区；
  // 焦点在内容区时，上下/右只在内容区移动、左回侧栏。避免上下键误跳到左侧导航。
  const inSidebar = !!active?.closest?.('.tvr-sidebar, .lsd')
  let scoped = candidates
  if (inSidebar) {
    if (dir === 'up' || dir === 'down') {
      scoped = candidates.filter((c) => !!c.el.closest('.tvr-sidebar, .lsd'))
    } else if (dir === 'right') {
      scoped = candidates.filter((c) => !c.el.closest('.tvr-sidebar, .lsd'))
    }
  } else if (dir !== 'left') {
    scoped = candidates.filter((c) => !c.el.closest('.tvr-sidebar, .lsd'))
  }
  if (!scoped.length) {
    // 当前区域内该方向没有可聚焦元素：停在这里并滚动内容，绝不跨区跳回侧栏
    revealInScroller(current.el)
    return
  }

  // 从侧栏向右进入内容区时，优先落在页面声明的初始焦点（搜索源 / 设置返回键 / 本地 Tab），
  // 而不是按几何距离误跳到“清空历史”这种角落按钮。
  if (inSidebar && dir === 'right') {
    const preferred = getCandidates().find(
      (c) => !c.el.closest('.tvr-sidebar, .lsd') && c.el.hasAttribute('data-tv-initial')
    )
    if (preferred) {
      focusTarget(preferred.el)
      return
    }
  }

  const ordered = scoreTargets(current.rect, scoped, dir)
  for (const next of ordered.slice(0, 40)) {
    if (next.el === current.el) continue
    focusTarget(next.el)
    return
  }
  revealInScroller(current.el)
}

function pageScroll(dir: 'up' | 'down'): void {
  const scroller =
    (document.querySelector(
      '[data-tv-layer] .mp-scroll, [data-tv-layer] .demo-scroll, [data-tv-layer] .settings-scroll'
    ) as HTMLElement | null) ||
    (document.querySelector(
      '.mp-scroll, .demo-scroll, .settings-scroll'
    ) as HTMLElement | null)
  if (!scroller) return
  scroller.scrollBy({ top: (dir === 'down' ? 1 : -1) * scroller.clientHeight * 0.75, behavior: 'smooth' })
}

async function runMediaAction(action: MediaAction): Promise<void> {
  const player = usePlayerStore()
  if (action === 'next') {
    player.playNext()
    return
  }
  if (action === 'prev') {
    player.playPrev()
    return
  }
  if (!player.currentSong || player.isLoading) return

  const wantPlay = action === 'play' ? true : action === 'pause' ? false : !player.isPlaying
  if (wantPlay === player.isPlaying) return

  if (wantPlay) {
    const ok = await webAudioEngine.play()
    if (ok) player.setPlaying(true)
    else window.dispatchEvent(new CustomEvent('player:replay-current'))
  } else {
    await webAudioEngine.pause()
    player.setPlaying(false)
  }
}

const MEDIA_KEY_ACTION: Record<string, MediaAction> = {
  MediaPlayPause: 'toggle',
  MediaPlay: 'play',
  MediaPause: 'pause',
  MediaTrackNext: 'next',
  MediaTrackPrevious: 'prev',
  MediaStop: 'pause'
}

/** 电视遥控器上的数字键：1~6 直达左侧导航 */
const NUMBER_ROUTES = ['/', '/playlist-square', '/search', '/local', '/playlist', '/settings']

function onKeyDown(event: KeyboardEvent): void {
  if (!enabled || event.defaultPrevented) return
  if (event.altKey || event.ctrlKey || event.metaKey) return

  const media = MEDIA_KEY_ACTION[event.key]
  if (media) {
    event.preventDefault()
    void runMediaAction(media)
    return
  }

  const dir = ARROW_DIR[event.key]
  if (dir) {
    const active = document.activeElement
    if (isMultilineEditable(active)) return
    if (isEditable(active) && (dir === 'left' || dir === 'right')) return
    if (isSlider(active) && (dir === 'left' || dir === 'right')) return
    // 单行输入：上下键离开输入框；左右键正常移动光标
    event.preventDefault()
    moveFocus(dir)
    return
  }

  if (event.key === 'Enter' || event.key === 'NumpadEnter' || event.key === ' ') {
    const active = document.activeElement as HTMLElement | null
    if (!active || active === document.body || isEditable(active)) return
    if (isNativeControl(active)) return
    event.preventDefault()
    activate(active)
    return
  }

  if (event.key === 'Escape') {
    if (isEditable(document.activeElement)) {
      ;(document.activeElement as HTMLElement).blur()
      return
    }
    const back = new CustomEvent('mobile:back', { cancelable: true })
    window.dispatchEvent(back)
    if (!back.defaultPrevented) {
      if (history.length > 1) history.back()
    }
    event.preventDefault()
    return
  }

  // 数字直达导航
  if (/^[1-6]$/.test(event.key) && !isEditable(document.activeElement)) {
    event.preventDefault()
    window.dispatchEvent(
      new CustomEvent('tv:navigate', { detail: NUMBER_ROUTES[Number(event.key) - 1] })
    )
    return
  }

  if (event.key === 'PageDown' || event.key === 'PageUp') {
    event.preventDefault()
    pageScroll(event.key === 'PageDown' ? 'down' : 'up')
  }
}

function onNativeMedia(event: Event): void {
  const detail = (event as CustomEvent<string>).detail
  if (['toggle', 'play', 'pause', 'next', 'prev'].includes(detail)) {
    void runMediaAction(detail as MediaAction)
  }
}

function onNativeKey(event: Event): void {
  const detail = (event as CustomEvent<string>).detail
  if (detail === 'up' || detail === 'down' || detail === 'left' || detail === 'right') {
    moveFocus(detail)
    return
  }
  if (detail === 'enter') {
    const active = document.activeElement as HTMLElement | null
    if (!active || active === document.body || isEditable(active)) return
    if (isNativeControl(active)) {
      active.click()
    } else {
      activate(active)
    }
    return
  }
  if (detail.startsWith('digit:')) {
    const index = Number(detail.slice(6)) - 1
    const path = NUMBER_ROUTES[index]
    if (path) window.dispatchEvent(new CustomEvent('tv:navigate', { detail: path }))
    return
  }
  if (detail === 'pageup') pageScroll('up')
  else if (detail === 'pagedown') pageScroll('down')
  else if (detail === 'menu') {
    const player = usePlayerStore()
    player.setPlayerPageShown(true)
    focusTvInitial(320)
  }
}

function onFocusIn(event: FocusEvent): void {
  if (!enabled) return
  const target = event.target as HTMLElement | null
  if (!target || target === document.body) return
  if (target.matches('input, textarea, select, [contenteditable="true"]')) return
  applyFocusRing(target)
}

// ==================== 安装 ====================

function ensureInstalled(): void {
  if (installed) return
  installed = true
  // 冒泡阶段：组件自己的键盘处理优先
  document.addEventListener('keydown', onKeyDown)
  document.addEventListener('focusin', onFocusIn)
  window.addEventListener('tv:media', onNativeMedia)
  window.addEventListener('tv:key', onNativeKey)
  watchDom()
  annotate(document)
  window.setTimeout(() => focusTvInitial(400), 600)

  // 调试接口：方便 adb / 控制台排查焦点问题
  ;(window as unknown as { __suchTv?: unknown }).__suchTv = {
    focusFirst,
    move: moveFocus,
    status: () => ({
      enabled,
      active: document.activeElement?.outerHTML?.slice(0, 160) || '',
      layer: getTopLayer() === document ? 'document' : (getTopLayer() as HTMLElement).dataset.tvLayer
    }),
    debug: (dir: Direction = 'right') => {
      const active = document.activeElement as HTMLElement | null
      if (!active) return null
      const candidates = getCandidates()
      const rect = active.getBoundingClientRect()
      const scored = scoreTargets(rect, candidates, dir).slice(0, 8).map((c) => ({
        cls: c.el.className,
        text: c.el.textContent?.trim().slice(0, 16) || '',
        rect: [c.rect.left, c.rect.top, c.rect.width, c.rect.height].map((n) => Math.round(n)),
        score: Math.round(c.score)
      }))
      return { active: active.className, rect: [rect.left, rect.top, rect.width, rect.height], cache: cache.length, scored }
    },
    refresh: () => {
      cache = []
      cacheAt = 0
      return getCandidates().map((c) => `${c.el.tagName}.${c.el.className}`)
    }
  }
}

/**
 * 安装遥控器支持。默认按环境自动判定；force=true 强制启用（调试用）。
 */
export function initTvSupport(force = false): boolean {
  if (force) {
    setTvEnabled(true)
    return true
  }
  applyTvMode(modeSetting)
  return enabled
}
