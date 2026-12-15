<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { NSpin, NEmpty, useMessage } from 'naive-ui'
import { searchMusic, type GMASong, type GMAPlaylist } from '../../apis/gma'
import { fetchHotSearches, type WyHotSearch } from '../../apis/netease'
import { useSettingsStore } from '../../stores/settingsStore'
import { usePlayerStore } from '../../stores/playerStore'
import { useV2PluginStore } from '../../stores/v2PluginStore'
import {
  mapGmaSong,
  mapV2Track,
  playSongs,
  platformLabel,
  formatPlayCount
} from '../helpers'
import type { PlayerSong } from '../../stores/playerStore'
import MobileSongRow from '../components/MobileSongRow.vue'
import MobileCover from '../components/MobileCover.vue'
import AppIcon from '../../ui/AppIcon.vue'

/**
 * 搜索页（1.6.0）
 * - 内置网易云 + Such v2 拓展音源（Apple Music / 酷狗 …）统一检索
 * - 热搜、历史、分页加载、结果源标识
 */
const route = useRoute()
const router = useRouter()
const settingsStore = useSettingsStore()
const player = usePlayerStore()
const v2Store = useV2PluginStore()
const message = useMessage()

const keyword = ref(String(route.query.q || ''))
const searching = ref(false)
const searched = ref(false)
const loadingMore = ref(false)
const activeTab = ref<'song' | 'playlist'>('song')
const songs = ref<PlayerSong[]>([])
const playlists = ref<GMAPlaylist[]>([])
const page = ref(1)
const hasMore = ref(false)
const hotSearches = ref<WyHotSearch[]>([])
const history = ref<string[]>([])

const HISTORY_KEY = 'such.search.history.v1'

type SourceSel = 'all' | 'wy' | string
const activeSource = ref<SourceSel>('all')

const pluginSources = computed(() => v2Store.sourceOptions)

const sourceChips = computed(() => [
  { key: 'all', label: '全部' },
  { key: 'wy', label: '网易云' },
  ...pluginSources.value.map((s) => ({ key: s.key, label: s.label }))
])

function loadHistory(): void {
  try {
    const raw = localStorage.getItem(HISTORY_KEY)
    history.value = raw ? (JSON.parse(raw) as string[]).slice(0, 12) : []
  } catch {
    history.value = []
  }
}

function pushHistory(word: string): void {
  const w = word.trim()
  if (!w) return
  history.value = [w, ...history.value.filter((x) => x !== w)].slice(0, 12)
  try {
    localStorage.setItem(HISTORY_KEY, JSON.stringify(history.value))
  } catch {
    // ignore
  }
}

function clearHistory(): void {
  history.value = []
  localStorage.removeItem(HISTORY_KEY)
}

function selectSource(key: string): void {
  activeSource.value = key
  if (keyword.value.trim()) void doSearch(true)
}

async function fetchNeteaseSongs(kw: string, p: number): Promise<{ list: PlayerSong[]; more: boolean }> {
  const res = await searchMusic(kw, p, 30, ['wy'], 'song')
  const list = res.songs.filter((s: GMASong) => !s.is_invalid).map(mapGmaSong)
  return { list, more: list.length >= 30 }
}

async function fetchPluginSongs(
  key: string,
  kw: string,
  p: number
): Promise<{ list: PlayerSong[]; more: boolean }> {
  try {
    const res = await v2Store.search(key, kw, p, 20)
    return { list: res.list.map(mapV2Track), more: res.hasMore }
  } catch (e) {
    console.warn('[search] 拓展音源失败', key, e)
    return { list: [], more: false }
  }
}

async function doSearch(reset: boolean): Promise<void> {
  const kw = keyword.value.trim()
  if (!kw) return
  if (reset) {
    page.value = 1
    songs.value = []
    playlists.value = []
    hasMore.value = false
    searched.value = true
    pushHistory(kw)
  }
  if (reset ? searching.value : loadingMore.value) return

  if (reset) searching.value = true
  else loadingMore.value = true

  const p = page.value

  try {
    if (activeTab.value === 'playlist') {
      // 歌单只有内置网易云接口提供
      const res = await searchMusic(kw, p, 30, ['wy'], 'playlist')
      playlists.value = reset ? res.playlists : [...playlists.value, ...res.playlists]
      hasMore.value = res.playlists.length >= 30
    } else {
      const tasks: Promise<{ list: PlayerSong[]; more: boolean }>[] = []
      const useAll = activeSource.value === 'all'
      if (useAll || activeSource.value === 'wy') tasks.push(fetchNeteaseSongs(kw, p))
      for (const src of pluginSources.value) {
        if (useAll || activeSource.value === src.key) {
          tasks.push(fetchPluginSongs(src.key, kw, p))
        }
      }
      const results = await Promise.all(tasks)
      const merged = results.flatMap((r) => r.list)
      // 给第三方源结果标注同曲的网易云 id：插件返回试听/VIP 时可秒切网易云，不必再等一次慢搜索
      const neteaseList = results.find((r) => r.list.some((x) => x.source === 'wy'))?.list || []
      if (neteaseList.length) {
        const keyOf = (x: PlayerSong): string =>
          `${String(x.title || '').toLowerCase().replace(/\s/g, '')}|${String(x.artist || '').toLowerCase().replace(/\s/g, '')}`
        const byKey = new Map<string, number>()
        for (const item of neteaseList) {
          const id = Number(item.sourceSongId || item.id)
          if (id) byKey.set(keyOf(item), id)
        }
        for (const item of merged) {
          if (item.source === 'wy') continue
          const hit = byKey.get(keyOf(item))
          if (hit) item.neteaseFallbackId = hit
        }
      }
      songs.value = reset ? merged : [...songs.value, ...merged]
      hasMore.value = results.some((r) => r.more)

      // 按用户设定的结果排序偏好稳定排序（内置源优先）
      const order = settingsStore.general.searchResultOrder || []
      if (order.length && reset) {
        songs.value.sort((a, b) => {
          const ia = order.indexOf(a.source || '')
          const ib = order.indexOf(b.source || '')
          return (ia === -1 ? 99 : ia) - (ib === -1 ? 99 : ib)
        })
      }
    }
    if (hasMore.value) page.value = p + 1
  } catch (e) {
    message.error(e instanceof Error ? e.message : '搜索失败')
  } finally {
    searching.value = false
    loadingMore.value = false
  }
}

function switchTab(tab: 'song' | 'playlist'): void {
  if (activeTab.value === tab) return
  activeTab.value = tab
  if (keyword.value.trim()) void doSearch(true)
}

function searchWord(word: string): void {
  keyword.value = word
  void doSearch(true)
}

function onScroll(e: Event): void {
  const el = e.target as HTMLElement
  if (!el || loadingMore.value || searching.value || !hasMore.value) return
  if (el.scrollTop + el.clientHeight >= el.scrollHeight - 240) {
    void doSearch(false)
  }
}

const playAt = (song: PlayerSong): void => {
  const idx = songs.value.findIndex((s) => String(s.id) === String(song.id))
  playSongs(songs.value, idx, 'search')
}

function openPlaylist(pl: GMAPlaylist): void {
  if (pl.source === 'wy' || pl.source === 'netease') {
    router.push(`/online-playlist/${pl.id}`)
  }
}

onMounted(() => {
  v2Store.hydrate()
  loadHistory()
  void fetchHotSearches().then((list) => {
    hotSearches.value = list.slice(0, 12)
  })
})

watch(
  () => route.query.q,
  (q) => {
    if (q && String(q) !== keyword.value) {
      keyword.value = String(q)
      void doSearch(true)
    }
  },
  { immediate: true }
)
</script>

<template>
  <div class="mp-page search-page">
    <div class="search-controls">
      <div class="mp-header mp-rise">
      <div>
        <div class="mp-title">搜索</div>
        <div class="mp-sub">网易云与拓展音源一网打尽</div>
      </div>
    </div>

    <div class="search-head mp-rise" style="--mp-rise-delay: 0.05s">
      <div class="mp-input search-input">
        <AppIcon name="search" :size="18" class="search-ic" />
        <input
          v-model="keyword"
          placeholder="搜索歌曲、歌手、歌单"
          enterkeyhint="search"
          @keyup.enter="doSearch(true)"
        />
        <button v-if="keyword" type="button" class="clear" aria-label="清空" @click="keyword = ''">
          <AppIcon name="close" :size="15" />
        </button>
      </div>
      <span class="search-btn mp-press" @click="doSearch(true)">搜索</span>
    </div>

    <div class="mp-chipbar mp-rise" style="--mp-rise-delay: 0.1s">
      <span
        v-for="s in sourceChips"
        :key="s.key"
        class="mp-chip"
        :class="{ active: activeSource === s.key }"
        :data-tv-initial="s.key === 'all' ? 'true' : undefined"
        @click="selectSource(s.key)"
      >
        {{ s.label }}
      </span>
    </div>

      <div class="mp-segment mp-rise" style="--mp-rise-delay: 0.14s">
        <span class="seg-item" :class="{ active: activeTab === 'song' }" @click="switchTab('song')">单曲</span>
        <span class="seg-item" :class="{ active: activeTab === 'playlist' }" @click="switchTab('playlist')">歌单</span>
      </div>

      <div
        v-if="!searched"
        class="search-block search-history-side mp-rise"
        style="--mp-rise-delay: 0.18s"
      >
        <div class="search-block-head">
          <span>搜索历史</span>
          <button v-if="history.length" type="button" class="block-action" @click="clearHistory">
            <AppIcon name="trash" :size="14" />
            清空
          </button>
        </div>
        <div v-if="history.length" class="word-wrap">
          <span v-for="w in history" :key="w" class="word-chip" @click="searchWord(w)">{{ w }}</span>
        </div>
        <p v-else class="history-empty">暂无搜索记录</p>
      </div>
    </div>

    <div class="mp-scroll" @scroll.passive="onScroll">
      <!-- 首屏：热搜 + 历史 -->
      <template v-if="!searched">
        <div class="search-block search-history-inline mp-rise" style="--mp-rise-delay: 0.18s">
          <div class="search-block-head">
            <span>搜索历史</span>
            <button v-if="history.length" type="button" class="block-action" @click="clearHistory">
              <AppIcon name="trash" :size="14" />
              清空
            </button>
          </div>
          <div v-if="history.length" class="word-wrap">
            <span v-for="w in history" :key="w" class="word-chip" @click="searchWord(w)">{{ w }}</span>
          </div>
          <p v-else class="history-empty">暂无搜索记录</p>
        </div>

        <div v-if="hotSearches.length" class="search-block mp-rise" style="--mp-rise-delay: 0.22s">
          <div class="search-block-head">
            <span>热搜榜</span>
            <span class="block-hint">数据来自网易云</span>
          </div>
          <div class="hot-list">
            <div v-for="(h, i) in hotSearches" :key="h.searchWord" class="hot-row" @click="searchWord(h.searchWord)">
              <span class="hot-rank" :class="{ top: i < 3 }">{{ i + 1 }}</span>
              <span class="hot-word">{{ h.searchWord }}</span>
              <span v-if="h.content" class="hot-content">{{ h.content }}</span>
            </div>
          </div>
        </div>

        <div v-else class="search-welcome">
          <AppIcon name="search" :size="30" />
          <div class="welcome-title">输入关键词开始搜索</div>
          <div class="welcome-sub">
            已启用 {{ pluginSources.length }} 个拓展音源
          </div>
        </div>
      </template>

      <template v-else>
        <div v-if="searching" class="mp-loading">
          <n-spin size="medium" />
          <span class="loading-text">正在搜索「{{ keyword }}」…</span>
        </div>

        <template v-else-if="activeTab === 'song'">
          <div class="result-meta" v-if="songs.length">
            <span>{{ songs.length }} 个结果</span>
            <span v-if="hasMore" class="meta-hint">继续下滑加载更多</span>
          </div>
          <div class="mp-list search-result-list" v-if="songs.length">
            <MobileSongRow
              v-for="(song, i) in songs"
              :key="`${song.source}-${song.id}-${i}`"
              :song="song"
              show-cover
              :playing="String(player.currentSong?.id) === String(song.id)"
              @click="playAt"
            >
              <template #action>
                <span class="source-tag">{{ platformLabel(song.source) }}</span>
              </template>
            </MobileSongRow>
          </div>
          <div v-if="loadingMore" class="mp-loading"><n-spin size="small" /></div>
          <div v-if="!hasMore && songs.length" class="list-end">— 已经到底了 —</div>
          <n-empty v-if="!songs.length" description="没有找到相关歌曲" style="padding: 60px 0" />
        </template>

        <template v-else>
          <div class="result-meta" v-if="playlists.length">
            <span>{{ playlists.length }} 个歌单</span>
          </div>
          <div class="mp-list search-result-list" v-if="playlists.length">
            <div
              v-for="pl in playlists"
              :key="`${pl.source}-${pl.id}`"
              class="pl-row"
              @click="openPlaylist(pl)"
            >
              <MobileCover :src="pl.cover" :size="72" class="pl-cover" />
              <div class="pl-main">
                <div class="pl-name">{{ pl.name }}</div>
                <div class="pl-sub">
                  <span class="source-tag">{{ platformLabel(pl.source) }}</span>
                  <span v-if="pl.trackCount">{{ pl.trackCount }} 首</span>
                  <span v-else-if="pl.playCount">{{ formatPlayCount(pl.playCount) }} 次播放</span>
                  <span v-if="pl.author?.name"> · {{ pl.author.name }}</span>
                </div>
              </div>
              <AppIcon name="chevron-right" :size="16" class="pl-arrow" />
            </div>
          </div>
          <n-empty v-if="searched && !playlists.length" description="没有找到相关歌单" style="padding: 60px 0" />
        </template>
      </template>

      <div class="mp-bottom-space"></div>
    </div>
  </div>
</template>

<style scoped>
.search-head {
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 6px 20px 4px;
}

.search-input {
  flex: 1 1 0;
  min-width: 0;
  width: auto;
}

.search-btn {
  flex: 0 0 auto;
  white-space: nowrap;
}

.search-ic {
  color: var(--mp-text-3);
  flex-shrink: 0;
}

.search-input .clear {
  width: 24px;
  height: 24px;
  border: 0;
  border-radius: 50%;
  background: var(--mp-fill-strong);
  color: var(--mp-text-2);
  display: flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
}

.search-btn {
  color: var(--mp-primary);
  font-size: var(--mp-font-body);
  font-weight: 600;
  flex-shrink: 0;
}

.search-block {
  padding: 16px 20px 4px;
}

.search-block-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  font-size: 14px;
  font-weight: 700;
  margin-bottom: 12px;
}

.block-action {
  display: inline-flex;
  align-items: center;
  gap: 3px;
  border: 0;
  background: transparent;
  color: var(--mp-text-3);
  font-size: 11.5px;
}

.block-hint {
  font-size: 10.5px;
  font-weight: 400;
  color: var(--mp-text-3);
}

.word-wrap {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
}

.history-empty {
  margin: 0;
  padding: 4px 2px 0;
  color: var(--mp-text-3);
  font-size: 12px;
  line-height: 1.5;
}

.word-chip {
  padding: 7px 13px;
  border-radius: 999px;
  background: var(--mp-fill);
  color: var(--mp-text-2);
  font-size: 12.5px;
}

.hot-list {
  background: var(--mp-bg-elevated);
  border-radius: var(--mp-r-lg);
  box-shadow: var(--mp-shadow-sm);
  overflow: hidden;
}

.hot-row {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 11px 14px;
  border-bottom: 0.5px solid var(--mp-separator);
}

.hot-row:last-child {
  border-bottom: 0;
}

.hot-rank {
  width: 20px;
  text-align: center;
  font-size: 13px;
  font-weight: 700;
  color: var(--mp-text-3);
  flex-shrink: 0;
}

.hot-rank.top {
  color: var(--mp-primary);
}

.hot-word {
  font-size: 13.5px;
  font-weight: 550;
  flex-shrink: 0;
}

.hot-content {
  flex: 1;
  min-width: 0;
  font-size: 11px;
  color: var(--mp-text-3);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
  text-align: right;
}

.search-welcome {
  padding: 70px 20px;
  text-align: center;
  color: var(--mp-text-3);
}

.welcome-title {
  margin-top: 12px;
  font-size: 14px;
  font-weight: 600;
  color: var(--mp-text-2);
}

.welcome-sub {
  margin-top: 5px;
  font-size: 11.5px;
}

.mp-loading {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 10px;
  padding: 46px 20px;
}

.loading-text {
  font-size: 12px;
  color: var(--mp-text-3);
}

.result-meta {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 8px 20px;
  font-size: 11.5px;
  color: var(--mp-text-3);
}

.meta-hint {
  opacity: 0.75;
}

.source-tag {
  max-width: 78px;
  overflow: hidden;
  white-space: nowrap;
  text-overflow: ellipsis;
  font-size: 10px;
  color: var(--mp-text-2);
  background: var(--mp-fill);
  border-radius: 6px;
  padding: 2px 7px;
  flex-shrink: 0;
}

.list-end {
  text-align: center;
  padding: 16px 0 4px;
  font-size: 10.5px;
  color: var(--mp-text-3);
  opacity: 0.7;
}

.pl-row {
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 10px 16px;
  border-bottom: 0.5px solid var(--mp-separator);
}

.pl-cover {
  width: 56px;
  height: 56px;
  border-radius: var(--mp-r-md);
  flex-shrink: 0;
}

.pl-main {
  flex: 1;
  min-width: 0;
}

.pl-name {
  font-size: 13.5px;
  font-weight: 600;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.pl-sub {
  display: flex;
  align-items: center;
  gap: 6px;
  margin-top: 4px;
  font-size: 11px;
  color: var(--mp-text-3);
}

.pl-arrow {
  color: var(--mp-text-3);
  flex-shrink: 0;
}

.search-history-side {
  display: none;
}

/* 横屏：左侧搜索/来源/历史，右侧热搜或搜索结果，不再纵向堆叠 */
@media (orientation: landscape) {
  .mp-page.search-page {
    display: grid;
    grid-template-columns: minmax(280px, 36%) minmax(0, 1fr);
    grid-template-rows: minmax(0, 1fr);
    gap: 16px;
    padding: 10px calc(16px + var(--sar, 0px)) 12px 14px;
    box-sizing: border-box;
  }

  .search-controls {
    height: 100%;
    min-height: 0;
    overflow-y: auto;
    padding-bottom: 10px;
    border-radius: var(--mp-r-lg);
    background: var(--mp-bg-elevated);
    box-shadow: var(--mp-shadow-sm);
    scrollbar-width: none;
  }

  .search-controls::-webkit-scrollbar {
    display: none;
  }

  .search-controls .mp-header {
    padding: 12px 14px 4px;
  }

  .search-controls .mp-sub {
    font-size: 11px;
  }

  .search-controls .search-head {
    padding: 4px 12px 4px;
    gap: 8px;
    min-width: 0;
  }

  .search-controls .search-input input {
    font-size: 14px;
  }

  .search-controls .search-btn {
    font-size: 13px;
  }

  .search-controls .mp-chipbar {
    flex-wrap: wrap;
    overflow: visible;
    gap: 6px;
    padding: 8px 12px 4px;
  }

  .search-controls .mp-chip {
    padding: 6px 13px;
    font-size: 12px;
  }

  .search-controls .mp-segment {
    margin: 6px 12px 8px;
  }

  .search-history-side {
    display: block;
    padding: 8px 12px 4px;
  }

  .search-history-side .search-block-head {
    margin-bottom: 8px;
  }

  .search-history-inline {
    display: none;
  }

  .search-page > .mp-scroll {
    grid-column: 2;
    height: 100%;
    padding: 0 0 0 18px;
    border-left: 0.5px solid var(--mp-separator);
  }

  .search-page > .mp-scroll .search-block {
    padding: 8px 4px 4px;
  }

  .search-page > .mp-scroll .result-meta {
    padding: 8px 4px;
  }

  /* 右侧结果栏只有约半屏宽，强制单列，避免歌名被压成一两个字 */
  body.is-mobile .search-page .search-result-list:not(.setting-list):not(.color-list) {
    grid-template-columns: minmax(0, 1fr);
  }
}

</style>
