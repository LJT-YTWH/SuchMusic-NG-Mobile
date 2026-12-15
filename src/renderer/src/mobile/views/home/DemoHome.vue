<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useRouter } from 'vue-router'
import { usePlayerStore } from '../../../stores/playerStore'
import { useSettingsStore } from '../../../stores/settingsStore'
import { fetchDailySongs, fetchHotSearches, type WyHotSearch, type WySong } from '../../../apis/netease/service'
import { fetchTopPlaylists, type TopPlaylistItem } from '../../../apis/netease/playlist/top-playlist'
import { mapNeteaseTrack, playSongs } from '../../helpers'
import { useLandscape } from '../../composables/useLandscape'
import { useAutoNaiveTheme } from '../../../themes/autoNaiveTheme'
import { coverUrlFor, blurCoverUrl } from '../../utils/imageUrl'
import defaultCover from '@renderer/assets/default-cover.png'

/**
 * 黑胶首页（首页 UI Demo 的移动端实装）
 *
 * 设计约定（按验收要求）：
 * - 视觉、卡片结构、唱片/热搜/快捷入口/歌单轨道均来自「首页UI demo2」，不做二次风格改造；
 * - 竖屏顶部复用经典首页的问候语 + 搜索胶囊，底部复用经典 PlayerDock；
 * - 横屏不另起一套导航，直接复用经典 LandscapeDock（左侧栏 + 右侧内容）；
 * - 黑胶只影响本页面，其他页面仍然使用社区版经典 UI。
 */
const router = useRouter()
const player = usePlayerStore()
const settings = useSettingsStore()
const { isLandscape } = useLandscape()
const { isDark } = useAutoNaiveTheme()

const dailySongs = ref<WySong[]>([])
const hotSearches = ref<WyHotSearch[]>([])
const playlists = ref<TopPlaylistItem[]>([])
const loadingPlaylists = ref(true)
const playlistColumns = computed(() => Math.max(1, Math.ceil((playlists.value.length || 6) / 2)))
const dailyCoverFailed = ref(false)
const hotCardRef = ref<HTMLElement | null>(null)
const hotListRef = ref<HTMLElement | null>(null)
const hotVisibleCount = ref(4)
let hotResizeObserver: ResizeObserver | null = null
let hotRecalcTimers: number[] = []

const today = new Date()
const dateText = `${String(today.getMonth() + 1).padStart(2, '0')}.${String(today.getDate()).padStart(2, '0')}`

const greeting = (): string => {
  const h = new Date().getHours()
  if (h < 6) return '夜深了'
  if (h < 12) return '早上好'
  if (h < 14) return '中午好'
  if (h < 18) return '下午好'
  return '晚上好'
}

const dailyCover = computed(() => {
  if (dailyCoverFailed.value) return defaultCover
  return dailySongs.value[0]?.al?.picUrl || defaultCover
})
const hotItems = computed(() => hotSearches.value.slice(0, 20))

/* ---------- 主题色 → 黑胶唱片配色（不再单独选色） ---------- */
function normalizeHexColor(input: string): string {
  const value = (input || '').trim()
  if (/^#[0-9a-f]{6}$/i.test(value)) return value
  if (/^#[0-9a-f]{3}$/i.test(value)) {
    return `#${value
      .slice(1)
      .split('')
      .map((c) => c + c)
      .join('')}`
  }
  return '#2C8EFD'
}

function hexToHsl(hex: string): [number, number, number] {
  const value = normalizeHexColor(hex).slice(1)
  const r = parseInt(value.slice(0, 2), 16) / 255
  const g = parseInt(value.slice(2, 4), 16) / 255
  const b = parseInt(value.slice(4, 6), 16) / 255
  const max = Math.max(r, g, b)
  const min = Math.min(r, g, b)
  const l = (max + min) / 2
  if (max === min) return [0, 0, Math.round(l * 100)]
  const d = max - min
  const sValue = l > 0.5 ? d / (2 - max - min) : d / (max + min)
  let h = 0
  if (max === r) h = (g - b) / d + (g < b ? 6 : 0)
  else if (max === g) h = (b - r) / d + 2
  else h = (r - g) / d + 4
  h /= 6
  return [Math.round(h * 360), Math.round(sValue * 100), Math.round(l * 100)]
}

const accentVars = computed<Record<string, string>>(() => {
  const base = normalizeHexColor(settings.appearance.customThemeColor || '#2C8EFD')
  const [h, s] = hexToHsl(base)
  const sat = Math.max(34, Math.min(92, s))
  const light = !isDark.value
  return {
    '--demo-coral': base,
    '--demo-stripe': light
      ? `hsla(${h}, ${Math.min(sat, 48)}%, 52%, 0.09)`
      : `hsla(${h}, ${Math.min(sat, 56)}%, 72%, 0.24)`,
    '--demo-mark-start': light ? `hsla(${h}, ${Math.min(sat, 55)}%, 93%, 0.95)` : `hsla(${h}, ${sat}%, 38%, 0.72)`,
    '--demo-mark-end': light ? `hsla(${h}, ${Math.min(sat, 50)}%, 87%, 0.8)` : `hsla(${h}, ${sat}%, 27%, 0.58)`,
    '--demo-play-start': `hsla(${h}, ${Math.max(52, sat)}%, 58%, 0.96)`,
    '--demo-play-end': `hsla(${h}, ${Math.max(48, sat)}%, 55%, 0.9)`,
    '--demo-daily-bg': light
      ? `linear-gradient(135deg, #ffffff 0%, hsl(${h}, ${Math.min(sat, 58)}%, 95%) 46%, hsl(${h}, ${Math.min(sat, 52)}%, 89%) 100%)`
      : `radial-gradient(ellipse at 100% 4%, hsla(${h}, ${sat}%, 22%, 0.58), transparent 62%), radial-gradient(ellipse at 52% 37%, hsla(${h}, ${sat}%, 29%, 0.42), transparent 64%), linear-gradient(115deg, hsl(${h}, ${sat}%, 8%) 0%, hsl(${h}, ${sat}%, 15%) 52%, hsl(${h}, ${sat}%, 17%) 100%)`,
    '--demo-record-bg': light
      ? 'linear-gradient(135deg, #303238 0%, #24262b 50%, #1c1e22 100%)'
      : `linear-gradient(135deg, hsl(${h}, ${Math.min(sat, 34)}%, 33%) 0%, hsl(${h}, ${Math.min(sat, 30)}%, 29%) 50%, hsl(${h}, ${Math.min(sat, 26)}%, 24%) 100%)`,
    '--demo-chart-bg': light
      ? `linear-gradient(135deg, #ffffff 0%, hsl(${h}, ${Math.min(sat, 52)}%, 95%) 48%, hsl(${h}, ${Math.min(sat, 46)}%, 90%) 100%)`
      : `radial-gradient(ellipse 24% 32% at 94% 102%, hsla(${h}, ${Math.min(sat, 66)}%, 56%, 0.11) 0%, transparent 100%), var(--demo-card-bg)`,
    '--demo-watermark': light ? 'rgba(29, 27, 25, 0.055)' : `hsla(${h}, ${sat}%, 30%, 0.26)`
  }
})

/* ---------- 热搜条数：按卡片真实高度计算，不写死 ---------- */
function recalcHotVisible(): void {
  const card = hotCardRef.value
  const list = hotListRef.value
  if (!card || !list) return
  const row = list.querySelector<HTMLElement>('li')
  if (!row) return
  const cardRect = card.getBoundingClientRect()
  const listRect = list.getBoundingClientRect()
  const rowRect = row.getBoundingClientRect()
  if (cardRect.height < 1 || rowRect.height < 1) return
  const gap = Number.parseFloat(getComputedStyle(list).rowGap || '0') || 0
  const available = cardRect.bottom - listRect.top - 4
  const rows = Math.max(1, Math.floor((available + gap) / (rowRect.height + gap)))
  const next = Math.max(2, Math.min(hotItems.value.length, rows + 1))
  if (next !== hotVisibleCount.value) hotVisibleCount.value = next
}


const shortcuts = [
  { label: '搜索', path: '/search', kind: 'search' },
  { label: '最近', path: '/recent', kind: 'recent' },
  { label: '收藏', path: '/playlist/favorite', kind: 'collection' },
  { label: '本地', path: '/local', kind: 'local' }
] as const

onMounted(() => {
  void fetchDailySongs()
    .then((songs) => {
      dailySongs.value = songs
    })
    .catch(() => [])

  void fetchHotSearches()
    .then(async (hot) => {
      hotSearches.value = hot
      await nextTick()
      recalcHotVisible()
    })
    .catch(() => [])

  void fetchTopPlaylists('全部', 24)
    .then((list) => {
      playlists.value = list
    })
    .catch(() => [])
    .finally(() => {
      loadingPlaylists.value = false
    })

  if (hotCardRef.value && typeof ResizeObserver !== 'undefined') {
    hotResizeObserver = new ResizeObserver(() => recalcHotVisible())
    hotResizeObserver.observe(hotCardRef.value)
  }
  window.addEventListener('resize', recalcHotVisible)
  // 首屏 / 旋转 / 电视模式切换时，卡片高度会在几帧内变化；多测几次避免沿用旧行数
  hotRecalcTimers = [120, 360, 900].map((delay) => window.setTimeout(recalcHotVisible, delay))
  void nextTick(recalcHotVisible)
})

watch(hotSearches, async () => {
  await nextTick()
  recalcHotVisible()
})

watch(isLandscape, async () => {
  await nextTick()
  recalcHotVisible()
})

onBeforeUnmount(() => {
  hotResizeObserver?.disconnect()
  hotResizeObserver = null
  window.removeEventListener('resize', recalcHotVisible)
  hotRecalcTimers.forEach((timer) => window.clearTimeout(timer))
  hotRecalcTimers = []
})

function openDaily(): void {
  router.push('/daily')
}

function playDaily(): void {
  if (!dailySongs.value.length) {
    router.push('/daily')
    return
  }
  const mapped = dailySongs.value.map((song) => mapNeteaseTrack(song))
  playSongs(mapped, 0, 'search')
}

function openHot(word: string): void {
  if (!word) return
  router.push({ path: '/search', query: { q: word } })
}

function openPlaylist(id: number): void {
  router.push(`/online-playlist/${id}`)
}

function onCoverError(event: Event): void {
  const img = event.target as HTMLImageElement
  if (!img || img.src.endsWith(defaultCover)) return
  img.src = defaultCover
}
</script>

<template>
  <div class="demo-home" :class="{ 'demo-home--land': isLandscape }" :style="accentVars">
    <div class="demo-scroll">
      <!-- 竖屏：经典首页的问候 + 搜索胶囊（横屏由左侧栏承担导航） -->
      <header v-if="!isLandscape" class="demo-classic-head">
        <div class="home-head">
          <div class="home-hello">{{ greeting() }}</div>
          <div class="home-sub">今天想听点什么？</div>
        </div>
        <div class="search-pill mp-press" @click="router.push('/search')">
          <i class="mgc_search_line"></i>
          <span>搜索歌曲、歌手、歌单</span>
        </div>
      </header>

      <main class="demo-dashboard" aria-label="SuchMusic 音乐首页">
        <!-- 每日推荐黑胶 -->
        <section
          class="daily-card card"
          data-tv-focusable="card"
          data-tv-initial
          role="button"
          tabindex="0"
          aria-label="打开每日推荐"
          @click="openDaily"
          @keydown.enter.prevent="openDaily"
        >
          <span class="matte-grain" aria-hidden="true"></span>
          <div class="record-shell" :class="{ 'is-spinning': player.isPlaying }" aria-hidden="true">
            <div class="vinyl">
              <img
                :src="coverUrlFor(dailyCover, 220)"
                alt=""
                decoding="async"
                draggable="false"
                @error="dailyCoverFailed = true"
              />
            </div>
          </div>
          <div class="daily-meta">
            <div class="daily-date">{{ dateText }}</div>
            <div class="daily-subtitle">每日推荐</div>
          </div>
          <button class="daily-play" type="button" aria-label="播放每日推荐" @click.stop="playDaily">
            <svg viewBox="0 0 24 24" aria-hidden="true">
              <path d="M8.2 5.4a1.3 1.3 0 0 1 2-1.1l9 6.6a1.3 1.3 0 0 1 0 2.2l-9 6.6a1.3 1.3 0 0 1-2-1.1V5.4Z" fill="currentColor" />
            </svg>
          </button>
        </section>

        <div class="middle-column">
          <!-- 网易云热搜榜 -->
          <section
            ref="hotCardRef"
            class="chart-card card hot-search-card"
            :class="{ 'is-compact': hotVisibleCount <= 3 }"
            data-tv-focusable="card"
            role="button"
            tabindex="0"
            aria-label="网易云热搜榜"
            @click="openHot(hotItems[0]?.searchWord || '')"
            @keydown.enter.prevent="openHot(hotItems[0]?.searchWord || '')"
          >
            <div class="chart-watermark" aria-hidden="true">HOT</div>
            <div class="chart-content">
              <h1 class="chart-heading">
                <button
                  type="button"
                  class="chart-first"
                  @click.stop="openHot(hotItems[0]?.searchWord || '')"
                >
                  {{ hotItems[0] ? `1.${hotItems[0].searchWord}` : '1.热搜暂不可用' }}
                </button>
              </h1>
              <p class="chart-artist">
                {{ hotItems[0]?.content || '网易云热搜' }}
              </p>
              <ol ref="hotListRef" class="chart-list">
                <li v-for="(item, index) in hotItems.slice(1, hotVisibleCount)" :key="item.searchWord">
                  <div class="chart-track">
                    <button type="button" class="chart-track-btn" @click.stop="openHot(item.searchWord)">
                      <strong>{{ index + 2 }}.{{ item.searchWord }}</strong>
                    </button>
                  </div>
                </li>
              </ol>
            </div>
          </section>

          <!-- 2×2 快捷入口（Demo 原始 SVG 图标） -->
          <nav class="shortcut-grid" aria-label="音乐快捷入口">
            <button
              v-for="item in shortcuts"
              :key="item.path"
              class="shortcut-card card"
              type="button"
              @click="router.push(item.path)"
            >
              <svg v-if="item.kind === 'search'" class="shortcut-icon" viewBox="0 0 40 40" aria-hidden="true">
                <circle cx="17" cy="17" r="11" fill="none" stroke="currentColor" stroke-width="3.6" />
                <path d="m25.5 25.5 8 8" fill="none" stroke="currentColor" stroke-width="3.8" stroke-linecap="round" />
              </svg>
              <svg v-else-if="item.kind === 'recent'" class="shortcut-icon" viewBox="0 0 40 40" aria-hidden="true">
                <circle cx="20" cy="20" r="17" fill="currentColor" />
                <path d="M20 11v10l6 3" fill="none" stroke="var(--demo-icon-cutout)" stroke-width="3.2" stroke-linecap="round" stroke-linejoin="round" />
              </svg>
              <svg v-else-if="item.kind === 'collection'" class="shortcut-icon" viewBox="0 0 40 40" aria-hidden="true">
                <circle cx="20" cy="20" r="16.5" fill="currentColor" />
                <circle cx="20" cy="20" r="5" fill="var(--demo-icon-cutout)" />
                <circle cx="20" cy="20" r="2" fill="currentColor" />
              </svg>
              <svg v-else class="shortcut-icon" viewBox="0 0 40 40" aria-hidden="true">
                <path d="M4 10a4 4 0 0 1 4-4h8l4 5h12a4 4 0 0 1 4 4v14a4 4 0 0 1-4 4H8a4 4 0 0 1-4-4V10Z" fill="currentColor" />
                <path d="M8 15h24" fill="none" stroke="var(--demo-icon-cutout)" stroke-width="2" stroke-linecap="round" />
              </svg>
              <span>{{ item.label }}</span>
            </button>
          </nav>
        </div>

        <!-- 在线热门歌单 -->
        <section
          class="playlist-rail"
          aria-label="在线热门歌单"
          :style="{ '--rail-cols': playlistColumns }"
        >
          <template v-if="loadingPlaylists">
            <span v-for="i in 6" :key="`plsk${i}`" class="playlist-card playlist-skeleton"></span>
          </template>
          <template v-else-if="playlists.length">
            <button
              v-for="playlist in playlists"
              :key="playlist.id"
              type="button"
              class="playlist-card card"
              @click="openPlaylist(playlist.id)"
            >
              <img
                :src="coverUrlFor(playlist.coverImgUrl || defaultCover, 200)"
                :alt="`${playlist.name}歌单封面`"
                loading="lazy"
                decoding="async"
                draggable="false"
                @error="onCoverError"
              />
              <span class="playlist-title">
                <span
                  class="playlist-title-bg"
                  aria-hidden="true"
                  :style="{ backgroundImage: `url(${blurCoverUrl(playlist.coverImgUrl || defaultCover)})` }"
                ></span>
                <span class="playlist-title-shade" aria-hidden="true"></span>
                <span class="playlist-title-text">{{ playlist.name }}</span>
              </span>
            </button>
          </template>
          <div v-else class="playlist-empty">歌单加载失败，下拉或稍后重试</div>
        </section>
      </main>

      <div class="demo-bottom-space"></div>
    </div>
  </div>
</template>

<style scoped>
@font-face {
  font-family: 'MiSans Demo';
  src: url('../../../assets/MiSansVF.ttf') format('truetype');
  font-style: normal;
  font-weight: 100 900;
  font-display: swap;
}

.demo-home {
  --demo-bg: #050607;
  --demo-coral: #ff777c;
  --demo-stripe: rgba(210, 145, 151, 0.24);
  --demo-mark-start: rgba(169, 44, 58, 0.72);
  --demo-mark-end: rgba(127, 32, 47, 0.58);
  --demo-play-start: rgba(244, 107, 123, 0.96);
  --demo-play-end: rgba(233, 123, 133, 0.9);
  --demo-daily-bg:
    radial-gradient(ellipse at 100% 4%, rgba(105, 10, 18, 0.58), transparent 62%),
    radial-gradient(ellipse at 52% 37%, rgba(131, 19, 28, 0.42), transparent 64%),
    linear-gradient(115deg, #30090e 0%, #5e0b11 52%, #6b0b11 100%);
  --demo-record-bg: linear-gradient(135deg, #7d3743 0%, #72313c 50%, #612a35 100%);
  --demo-chart-bg:
    linear-gradient(135deg, #15181f 0%, #1c1b22 58%, #1b1e25 100%);
  --demo-watermark: rgba(116, 23, 39, 0.26);

  --mp-text: #f5f5f6;
  --mp-text-2: rgba(245, 245, 246, 0.62);
  --mp-text-3: rgba(245, 245, 246, 0.4);
  --mp-fill: rgba(255, 255, 255, 0.07);
  --mp-fill-strong: rgba(255, 255, 255, 0.13);

  --demo-page-bg: radial-gradient(ellipse at 50% 40%, #0a0b0d 0%, #050607 68%, #020303 100%);
  --demo-page-solid: #050607;
  --demo-fade: linear-gradient(0deg, #050607 18%, rgba(5, 6, 7, 0.92) 42%, rgba(5, 6, 7, 0) 100%);
  --demo-text: #f7f7f7;
  --demo-text-2: rgba(245, 245, 246, 0.55);
  --demo-text-3: rgba(245, 245, 246, 0.4);
  --demo-fill: rgba(255, 255, 255, 0.075);
  --demo-fill-strong: rgba(255, 255, 255, 0.12);
  --demo-card-bg: #1d1e20;
  --demo-card-hover: #242527;
  --demo-playlist-title-bg: linear-gradient(0deg, rgba(139, 130, 107, 0.7), rgba(153, 142, 114, 0.5));
  --demo-playlist-title-color: #fff;
  --demo-icon-cutout: #241f20;
  --demo-empty: rgba(245, 245, 246, 0.4);
  --demo-shadow: 0 10px 28px rgba(0, 0, 0, 0.18);

  position: relative;
  flex: 1;
  min-height: 0;
  overflow: hidden;
  background: var(--demo-page-bg);
  color: var(--demo-text);
  font-family: 'MiSans Demo', 'PingFang SC', 'Microsoft YaHei', sans-serif;
  -webkit-font-smoothing: antialiased;
}

/* 浅色主题：黑胶首页切换为暖白画布，避免黑页面 + 白色底栏的分裂感；
   唱片 / 热搜仍是深色展示卡，作为画面里的重点色块。 */
:global(html[data-theme='light'] .demo-home) {
  --demo-page-bg:
    linear-gradient(180deg, rgba(245, 245, 247, 0) 48%, #f5f5f7 84%),
    radial-gradient(ellipse at 50% 38%, #ffffff 0%, #f8f8f9 62%, #f5f5f7 100%);
  --demo-page-solid: #f5f5f7;
  --demo-fade: linear-gradient(0deg, #f5f5f7 0%, rgba(245, 245, 247, 0.98) 36%, rgba(245, 245, 247, 0.78) 58%, rgba(245, 245, 247, 0) 100%);
  --demo-text: #1d1b19;
  --demo-text-2: rgba(29, 27, 25, 0.58);
  --demo-text-3: rgba(29, 27, 25, 0.42);
  --demo-fill: rgba(24, 22, 20, 0.055);
  --demo-fill-strong: rgba(24, 22, 20, 0.1);
  --demo-card-bg: #ffffff;
  --demo-card-hover: #fafafa;
  --demo-playlist-title-bg: linear-gradient(0deg, rgba(255, 255, 255, 0.96), rgba(248, 248, 250, 0.76));
  --demo-playlist-title-color: #1d1b19;
  --demo-icon-cutout: #ffffff;
  --demo-empty: rgba(29, 27, 25, 0.44);
  --demo-shadow: 0 10px 24px rgba(16, 18, 24, 0.06);
}

/* 横屏浅色下卡片贴到屏幕底边，阴影会在底栏上方压出一圈灰带；
   去掉阴影让画布和侧栏保持同一块纯色。 */
:global(html[data-theme='light'] .demo-home--land .card) {
  box-shadow: none;
}

/* 浅色模式：每日推荐与热搜卡改为白色卡面，深色元素只保留黑胶唱片本身 */
:global(html[data-theme='light'] .matte-grain) {
  opacity: 0.04;
  mix-blend-mode: normal;
}

:global(html[data-theme='light'] .daily-card::before) {
  display: none;
}

:global(html[data-theme='light'] .daily-card::after) {
  opacity: 0.35;
}

:global(html[data-theme='light'] .record-shell) {
  box-shadow:
    0 12px 30px rgba(16, 18, 24, 0.16),
    inset 0 0 0 1px rgba(255, 255, 255, 0.04);
}

:global(html[data-theme='light'] .record-shell::after) {
  border-color: rgba(16, 18, 24, 0.06);
  box-shadow: 0 0 18px rgba(16, 18, 24, 0.06);
}

:global(html[data-theme='light'] .daily-date) {
  color: #1d1b19;
}

:global(html[data-theme='light'] .daily-subtitle) {
  color: rgba(29, 27, 25, 0.55);
}

:global(html[data-theme='light'] .daily-play) {
  color: #ffffff;
  background: #1d1b19;
  box-shadow: 0 6px 18px rgba(16, 18, 24, 0.2);
}

:global(html[data-theme='light'] .daily-play:hover) {
  background: #000000;
}

:global(html[data-theme='light'] .chart-first),
:global(html[data-theme='light'] .chart-track) {
  color: #1d1b19;
}

:global(html[data-theme='light'] .chart-artist) {
  color: rgba(29, 27, 25, 0.52);
}

:global(html[data-theme='light'] .chart-muted) {
  color: rgba(29, 27, 25, 0.34);
}

.demo-home:not(.demo-home--land)::after {
  content: '';
  position: absolute;
  z-index: 50;
  right: 0;
  bottom: 0;
  left: 0;
  height: calc(176px + var(--sab, 0px));
  background: var(--demo-fade);
  pointer-events: none;
}

.demo-scroll {
  height: 100%;
  overflow-y: auto;
  overflow-x: hidden;
  overscroll-behavior: contain;
  padding: 0 14px calc(112px + var(--sab, 0px));
  scrollbar-width: none;
}

.demo-scroll::-webkit-scrollbar {
  display: none;
}

/* 竖屏顶部：复用经典首页的问候与搜索胶囊，只换深色 token */
.demo-classic-head {
  padding: 0 8px;
}

.home-head {
  padding: 20px 0 0;
}

.home-hello {
  font-size: 28px;
  font-weight: 800;
  letter-spacing: -0.4px;
  color: var(--demo-text);
  line-height: 1.15;
}

.home-sub {
  margin-top: 5px;
  font-size: 14px;
  color: var(--demo-text-2);
}

.search-pill {
  display: flex;
  align-items: center;
  gap: 8px;
  height: 44px;
  margin: 16px 0 0;
  padding: 0 16px;
  border-radius: 22px;
  background: var(--demo-fill);
  color: var(--demo-text-3);
  font-size: 14px;
  transition: background 0.16s ease, transform 0.16s ease;
}

.search-pill:active {
  background: var(--demo-fill-strong);
  transform: scale(0.99);
}

.search-pill i {
  font-size: 17px;
  transform: translateX(-0.5px);
}

.demo-dashboard {
  display: flex;
  flex-direction: column;
  gap: 16px;
  padding: 16px 0 0;
}

.card {
  position: relative;
  overflow: hidden;
  border: 0;
  box-shadow: var(--demo-shadow);
  transition: transform 180ms ease, filter 180ms ease;
}

.card:active {
  transform: scale(0.985);
}

.matte-grain {
  position: absolute;
  z-index: 8;
  inset: 0;
  border-radius: inherit;
  opacity: 0.055;
  mix-blend-mode: normal;
  background-image: url("data:image/svg+xml,%3Csvg viewBox='0 0 180 180' xmlns='http://www.w3.org/2000/svg'%3E%3Cfilter id='n'%3E%3CfeTurbulence type='fractalNoise' baseFrequency='.78' numOctaves='4' stitchTiles='stitch'/%3E%3CfeColorMatrix type='saturate' values='0'/%3E%3C/filter%3E%3Crect width='100%25' height='100%25' filter='url(%23n)' opacity='.48'/%3E%3C/svg%3E");
  background-size: 180px 180px;
  pointer-events: none;
}

/* ==================== 每日推荐黑胶卡 ==================== */
.daily-card {
  isolation: isolate;
  width: min(100%, 44dvh);
  margin: 0 auto;
  aspect-ratio: 354 / 531;
  border-radius: 22px;
  cursor: pointer;
  container-type: inline-size;
  background: var(--demo-daily-bg);
}

.daily-card::before {
  content: '';
  position: absolute;
  z-index: 1;
  inset: 0;
  background:
    linear-gradient(90deg, rgba(4, 5, 10, 0.25), transparent 45%),
    linear-gradient(0deg, rgba(5, 6, 11, 0.98) 0%, rgba(9, 6, 12, 0.78) 17%, rgba(15, 6, 12, 0.2) 38%, transparent 58%);
  pointer-events: none;
}

.daily-card::after {
  content: '';
  position: absolute;
  z-index: 1;
  right: -400px;
  bottom: -400px;
  width: 800px;
  height: 800px;
  border-radius: 50%;
  opacity: 0.6;
  background: repeating-radial-gradient(circle at center, transparent 0 9.5px, var(--demo-stripe) 10px 10.8px, transparent 11.3px 12px);
  -webkit-mask-image: radial-gradient(circle at center, #000 0 181px, transparent 182px);
  mask-image: radial-gradient(circle at center, #000 0 181px, transparent 182px);
  pointer-events: none;
}

.record-shell {
  position: absolute;
  z-index: 2;
  top: 6.6%;
  left: 9.3%;
  width: 82%;
  aspect-ratio: 1;
  border-radius: 50%;
  background: var(--demo-record-bg);
  box-shadow:
    0 0 1px rgba(224, 118, 123, 0.38),
    0 0 24px rgba(202, 52, 58, 0.11),
    0 14px 28px rgba(0, 0, 0, 0.24),
    inset 0 0 16px rgba(238, 137, 141, 0.08);
}

.record-shell::after {
  content: '';
  position: absolute;
  inset: -2.4%;
  z-index: -1;
  border-radius: inherit;
  border: 1px solid rgba(255, 105, 98, 0.08);
  box-shadow: 0 0 22px rgba(255, 68, 60, 0.12);
}

.vinyl {
  position: absolute;
  inset: 5.86%;
  overflow: hidden;
  border-radius: 50%;
  background: repeating-radial-gradient(circle, #101119 0 2px, #0d0f17 2.5px 4px, #11121a 4.5px 6px);
  box-shadow: inset 0 0 30px rgba(0, 0, 0, 0.72), 0 4px 15px rgba(0, 0, 0, 0.42);
}

.vinyl::after {
  content: '';
  position: absolute;
  inset: 0;
  border-radius: 50%;
  background: linear-gradient(125deg, rgba(255, 255, 255, 0.08), transparent 34%, transparent 70%, rgba(255, 255, 255, 0.025));
  pointer-events: none;
}

.vinyl img {
  position: absolute;
  top: 15.24%;
  left: 15.24%;
  width: 69.53%;
  height: 69.53%;
  border-radius: 50%;
  object-fit: cover;
}

.record-shell.is-spinning .vinyl {
  will-change: transform;
  animation: demo-record-spin 18s linear infinite;
}

@keyframes demo-record-spin {
  to {
    transform: rotate(360deg);
  }
}

.daily-meta {
  position: absolute;
  z-index: 3;
  left: 12.43%;
  bottom: 10.55%;
  min-width: 0;
  max-width: 58%;
}

.daily-date {
  font-size: 14.69cqw;
  font-weight: 750;
  line-height: 1;
  letter-spacing: -0.35cqw;
  color: #f7f7f8;
  font-variant-numeric: tabular-nums;
}

.daily-subtitle {
  margin-top: 2.82cqw;
  color: #c9c9ce;
  font-size: 5.65cqw;
  font-weight: 560;
  line-height: 1.2;
  letter-spacing: 0.28cqw;
}

.daily-play {
  position: absolute;
  z-index: 9;
  right: 7.06%;
  border: 0;
  outline: none;
  -webkit-tap-highlight-color: transparent;
  bottom: 13.18%;
  display: grid;
  width: 18.64%;
  aspect-ratio: 1;
  padding: 0;
  place-items: center;
  border-radius: 50%;
  color: #25282a;
  background: #f2f3f5;
  box-shadow: 0 4px 18px rgba(0, 0, 0, 0.18);
  transition: transform 160ms ease, background 160ms ease;
}

.daily-play:hover {
  transform: scale(1.07);
  background: #ffffff;
}

.daily-play svg {
  width: 47%;
  height: 47%;
  margin-left: 4.5%;
}

/* ==================== 热搜卡 ==================== */
.middle-column {
  display: flex;
  flex-direction: column;
  gap: 16px;
  width: min(100%, 44dvh);
  margin: 0 auto;
  container-type: inline-size;
}

.chart-card {
  isolation: isolate;
  width: 100%;
  aspect-ratio: 344 / 254;
  border-radius: 6.1cqw;
  cursor: default;
  container-type: inline-size;
  background: var(--demo-chart-bg);
}

.chart-watermark {
  position: absolute;
  z-index: 1;
  top: 16.57cqw;
  right: -4.36cqw;
  color: var(--demo-watermark);
  font-family: Arial Black, sans-serif;
  font-size: 23.55cqw;
  font-weight: 900;
  line-height: 1;
  letter-spacing: -2.03cqw;
  transform: rotate(-8deg);
  pointer-events: none;
}

.chart-content {
  position: relative;
  z-index: 2;
  padding: 7.85cqw 8.14cqw 0;
}

/* 热搜不足 4 条时，把标题+列表整体在卡片内垂直居中，避免底部留白过大 */
.hot-search-card.is-compact .chart-content {
  display: flex;
  height: 100%;
  box-sizing: border-box;
  flex-direction: column;
  justify-content: center;
  padding-bottom: 4.2cqw;
}

.chart-heading {
  height: 12.5cqw;
  margin: 0;
  overflow: hidden;
  font-size: 8.72cqw;
  font-weight: 540;
  line-height: 12.5cqw;
  letter-spacing: -0.2cqw;
  white-space: nowrap;
}

.chart-first {
  display: block;
  margin-left: -1.7cqw;
  padding: 0.6cqw 1.7cqw;
  border: 0;
  border-radius: 2.5cqw;
  outline: none;
  -webkit-tap-highlight-color: transparent;
  width: 100%;
  max-width: 80.8cqw;
  padding: 0;
  overflow: hidden;
  color: #f7f7f7;
  background: none;
  font: inherit;
  letter-spacing: inherit;
  text-align: left;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.hot-search-card .chart-heading {
  font-size: 7.5cqw;
  letter-spacing: -0.1cqw;
}

.chart-artist {
  height: 7.85cqw;
  margin: 0.87cqw 0 0;
  overflow: hidden;
  color: #b8b8bd;
  font-size: 5.23cqw;
  font-weight: 400;
  line-height: 7.85cqw;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.chart-list {
  display: grid;
  gap: 1.7cqw;
  margin: 4.4cqw 0 0;
  padding: 0;
  list-style: none;
}

.chart-track {
  display: flex;
  width: 100%;
  height: 12.21cqw;
  padding: 0;
  align-items: flex-start;
  color: #f2f1f2;
  background: none;
  font-size: 5.81cqw;
  line-height: 8.14cqw;
  text-align: left;
  white-space: nowrap;
}

.chart-track-btn {
  display: block;
  margin-left: -2.3cqw;
  padding: 0.8cqw 2.3cqw;
  border: 0;
  border-radius: 2.5cqw;
  outline: none;
  -webkit-tap-highlight-color: transparent;
  max-width: 100%;
  padding: 0;
  overflow: hidden;
  color: inherit;
  background: none;
  font: inherit;
  text-align: left;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.chart-track strong {
  font-weight: 630;
}

.chart-muted {
  color: rgba(242, 241, 242, 0.34);
}

/* ==================== 快捷入口 ==================== */
.shortcut-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  grid-auto-rows: auto;
  gap: 4.94cqw 5.81cqw;
  width: 100%;
  margin: 0;
}

.shortcut-card {
  display: flex;
  height: auto;
  aspect-ratio: 160 / 115;
  padding: 0 0 2.33cqw;
  align-items: center;
  justify-content: center;
  flex-direction: column;
  gap: 2.62cqw;
  border-radius: 5.81cqw;
  color: var(--demo-text);
  background: var(--demo-card-bg);
  font-size: 6.36cqw;
  font-weight: 620;
  line-height: 1;
}

.shortcut-card:hover {
  color: var(--demo-text);
  background: var(--demo-card-hover);
}

.shortcut-icon {
  width: 10.47cqw;
  height: 10.47cqw;
  color: var(--demo-coral);
  filter: drop-shadow(0 0 10px rgba(255, 103, 111, 0.06));
}

/* ==================== 歌单轨道 ==================== */
.playlist-rail {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 3.5cqw;
  width: min(100%, 44dvh);
  margin: 0 auto;
  container-type: inline-size;
}

.playlist-card {
  position: relative;
  width: 100%;
  aspect-ratio: 250 / 252;
  padding: 0;
  overflow: hidden;
  /* 屏幕外歌单卡跳过渲染/解码，旋转与横向滚动时显著减少重栅格化范围 */
  content-visibility: auto;
  contain-intrinsic-size: auto 178px;
  border-radius: clamp(10px, 4.5cqw, 16px);
  background: #1c1d1f;
  color: #fff;
  text-align: left;
}

.playlist-card > img {
  width: 100%;
  height: 100%;
  object-fit: cover;
  transition: transform 450ms cubic-bezier(0.2, 0.7, 0.2, 1);
}

.playlist-card:hover > img {
  transform: scale(1.035);
}

.playlist-skeleton {
  background:
    linear-gradient(100deg, transparent 20%, rgba(255, 255, 255, 0.06) 40%, transparent 60%) 0 0 / 220% 100%,
    #16171b;
  animation: demo-skeleton 1.35s ease-in-out infinite;
}

:global(html[data-theme='light'] .playlist-skeleton) {
  background:
    linear-gradient(100deg, transparent 20%, rgba(255, 255, 255, 0.7) 40%, transparent 60%) 0 0 / 220% 100%,
    #e6e0d9;
}

@keyframes demo-skeleton {
  to {
    background-position: -220% 0;
  }
}

.playlist-title {
  position: absolute;
  right: 0;
  bottom: 0;
  left: 0;
  display: block;
  height: 25%;
  padding: 4.4cqw 3.5cqw 2.6cqw;
  overflow: hidden;
  color: var(--demo-playlist-title-color);
  background: transparent;
  font-size: 4.4cqw;
  font-weight: 480;
  line-height: 6.6cqw;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.playlist-title-bg {
  position: absolute;
  inset: -2px;
  z-index: 0;
  background-size: cover;
  background-position: center;
  pointer-events: none;
}

.playlist-title-shade {
  position: absolute;
  inset: 0;
  z-index: 1;
  background: var(--demo-playlist-title-bg);
  pointer-events: none;
}

.playlist-title-text {
  position: relative;
  z-index: 2;
  display: block;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.playlist-empty {
  grid-column: 1 / -1;
  padding: 28px 0;
  color: var(--demo-empty);
  font-size: 13px;
  text-align: center;
}

.demo-bottom-space {
  height: 12px;
}

/* ==================== 横屏：左侧经典侧栏 + 右侧 Demo 仪表盘 ==================== */
.demo-home--land .demo-scroll {
  display: flex;
  overflow-x: auto;
  overflow-y: hidden;
  padding: 10px 12px;
  box-sizing: border-box;
  scrollbar-width: none;
  overscroll-behavior-x: contain;
  -webkit-overflow-scrolling: touch;
}

.demo-home--land .demo-scroll::-webkit-scrollbar {
  display: none;
}

/* 横屏时每日推荐、快捷入口、热搜和歌单在同一条横向轨道上，
   左滑是整块仪表盘一起移动，而不是只有歌单自己滚动。 */
.demo-home--land .demo-dashboard {
  flex: 0 0 auto;
  flex-direction: row;
  align-items: stretch;
  gap: 12px;
  width: max-content;
  min-width: 100%;
  height: 100%;
  min-height: 0;
  padding: 0;
}

.demo-home--land .daily-card {
  flex: 0 0 auto;
  width: auto;
  height: 100%;
  margin: 0;
}

.demo-home--land .middle-column {
  flex: 0 0 300px;
  width: 300px;
  min-width: 0;
  height: 100%;
  margin: 0;
  gap: 9px;
}

.demo-home--land .chart-card {
  flex: 0 0 206px;
  width: 100%;
  height: auto;
  min-height: 0;
  aspect-ratio: auto;
}

.demo-home--land .shortcut-grid {
  flex: 1 1 auto;
  min-height: 0;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  grid-template-rows: repeat(2, minmax(0, 1fr));
  gap: 6px;
}

.demo-home--land .shortcut-card {
  height: 100%;
  aspect-ratio: auto;
  gap: 2px;
  padding-bottom: 2px;
  border-radius: 13px;
  font-size: 12px;
}

.demo-home--land .shortcut-icon {
  width: 21px;
  height: 21px;
}

.demo-home--land .playlist-rail {
  flex: 0 0 auto;
  display: grid;
  height: 100%;
  margin: 0;
  grid-auto-flow: column;
  grid-template-columns: none;
  grid-template-rows: repeat(2, minmax(0, 1fr));
  grid-auto-columns: 190px;
  gap: 8px;
  width: calc(var(--rail-cols) * 190px + (var(--rail-cols) - 1) * 8px);
  overflow: visible;
}

.demo-home--land .playlist-card {
  width: 100%;
  height: 100%;
  aspect-ratio: auto;
}

.demo-home--land .playlist-title {
  display: flex;
  height: 16%;
  padding: 0 9px 5px;
  align-items: flex-end;
  font-size: 12px;
  line-height: 1.35;
}

.demo-home--land .playlist-title-text {
  width: 100%;
}

.demo-home--land .demo-bottom-space {
  display: none;
}

/* 电视遥控器焦点：Demo 卡也能被 tv.css 统一描边 */
.demo-home [data-tv-focusable='card'] {
  outline: none;
}


@media (orientation: landscape) {
  .demo-home:not(.demo-home--land) .demo-dashboard {
    flex-direction: row;
  }
}
</style>
