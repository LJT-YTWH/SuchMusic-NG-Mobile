<script setup lang="ts">
import { ref, computed, onMounted } from 'vue'
import { NSpin, NEmpty, useMessage } from 'naive-ui'
import { appDialog } from '../../ui/dialog/service'
import { useLocalMusicStore, type LocalSong } from '../../stores/localMusicStore'
import { usePlayerStore, type PlayerSong } from '../../stores/playerStore'
import { usePlaylistStore, type PlaylistTrack } from '../../stores/playlistStore'
import MobileSongRow from '../components/MobileSongRow.vue'
import MobileCoverFlow, { type CoverFlowItem } from '../components/MobileCoverFlow.vue'
import AppSheet from '../../ui/dialog/AppSheet.vue'
import AppIcon from '../../ui/AppIcon.vue'
import LayoutModeToggle from '../components/LayoutModeToggle.vue'
import { useVirtualRows } from '../composables/useVirtualRows'
import { useLibraryLayout } from '../composables/useLibraryLayout'
import { useLandscape } from '../composables/useLandscape'
import { tvState } from '../tv/remoteControl'

const localStore = useLocalMusicStore()
const player = usePlayerStore()
const playlistStore = usePlaylistStore()
const message = useMessage()

const filter = ref('')
const browseMode = ref<'songs' | 'albums' | 'artists' | 'folders'>('songs')
const scanning = computed(() => localStore.loading)

const songs = computed(() => {
  const kw = filter.value.trim().toLowerCase()
  if (!kw) return localStore.songs
  return localStore.songs.filter(
    (s) =>
      s.name?.toLowerCase().includes(kw) ||
      s.ar?.some((a) => a.name?.toLowerCase().includes(kw)) ||
      s.al?.name?.toLowerCase().includes(kw)
  )
})

function mapSong(s: LocalSong): PlayerSong {
  return {
    id: s.id,
    title: s.name,
    artist: s.ar?.map((a) => a.name).join(' / ') || '本地音乐',
    album: s.al?.name || '',
    cover: s.picUrl || '',
    thumb: s.thumb || '',
    durationMs: s.dt || 0,
    filePath: s.filePath,
    source: 'local',
    sourceSongId: s.id
  }
}

const playerSongs = computed(() => songs.value.map(mapSong))

// 长列表虚拟滚动：本地曲库可能上千首，仅渲染可视区域
// 横屏下列表是双列网格，虚拟滚动必须按「行」计算（每行 2 首）
const { isLandscape } = useLandscape()
const listColumns = computed(() => (isLandscape.value ? 2 : 1))
const {
  visibleItems: visiblePlayerSongs,
  paddingTop: listPaddingTop,
  paddingBottom: listPaddingBottom,
  onScroll: onListScroll
} = useVirtualRows({ items: playerSongs, columns: listColumns })

async function rescan(): Promise<void> {
  try {
    await localStore.scanMusic()
    if (!localStore.songs.length) {
      message.info('未发现本地音乐，请确认已授予存储权限')
    }
  } catch (e) {
    message.error(e instanceof Error ? e.message : '扫描失败')
  }
}

async function addDir(): Promise<void> {
  try {
    const result = (await window.electron.ipcRenderer.invoke('local-music:choose-scan-dirs')) as {
      canceled: boolean
      dirs: string[]
    }
    if (!result.canceled && result.dirs.length) {
      await localStore.scanMusic()
    }
  } catch (e) {
    console.error(e)
  }
}

const playAt = (song: PlayerSong): void => {
  const list = playerSongs.value
  const idx = list.findIndex((s) => String(s.id) === String(song.id))
  player.setPlaylistForSource('local', list, true)
  player.playSongAtIndex(idx)
  player.setPlayerPageShown(true)
}

// ==================== 批量管理 ====================

const selectMode = ref(false)
const selected = ref<Set<string>>(new Set())

function toggleSelectMode(): void {
  selectMode.value = !selectMode.value
  selected.value = new Set()
}

function isSelected(song: PlayerSong): boolean {
  return selected.value.has(String(song.id))
}

function toggleSelect(song: PlayerSong): void {
  const id = String(song.id)
  const next = new Set(selected.value)
  if (next.has(id)) next.delete(id)
  else next.add(id)
  selected.value = next
}

const allSelected = computed(
  () => playerSongs.value.length > 0 && selected.value.size === playerSongs.value.length
)

function toggleSelectAll(): void {
  if (allSelected.value) {
    selected.value = new Set()
  } else {
    selected.value = new Set(playerSongs.value.map((s) => String(s.id)))
  }
}

function onRowClick(song: PlayerSong): void {
  if (selectMode.value) {
    toggleSelect(song)
  } else {
    playAt(song)
  }
}

const selectedSongs = computed(() =>
  playerSongs.value.filter((s) => selected.value.has(String(s.id)))
)

// 批量删除
function removeSelected(): void {
  const list = selectedSongs.value
  if (!list.length) {
    message.info('请先选择歌曲')
    return
  }
  void (async () => {
    const ok = await appDialog.confirm(
      `确定从设备删除选中的 ${list.length} 首歌曲吗？此操作不可恢复。`,
      { title: '批量删除', confirmText: '删除', danger: true }
    )
    if (!ok) return
    try {
      const paths = list.map((s) => s.filePath).filter(Boolean) as string[]
      await window.electron.ipcRenderer.invoke('local-music:delete', paths)
      const ids = new Set(list.map((s) => String(s.id)))
      localStore.songs = localStore.songs.filter((s) => !ids.has(String(s.id)))
      selected.value = new Set()
      selectMode.value = false
      message.success(`已删除 ${list.length} 首歌曲`)
    } catch {
      message.error('删除失败')
    }
  })()
}

// 批量保存为歌单（新建 或 追加到已有歌单）
const showSavePlaylist = ref(false)
const newPlaylistName = ref('')

function trackOf(song: PlayerSong): PlaylistTrack {
  return {
    id: song.id,
    title: song.title,
    artist: song.artist,
    album: song.album,
    cover: song.cover,
    filePath: song.filePath,
    durationMs: song.durationMs,
    source: song.source,
    sourceSongId: song.sourceSongId
  }
}

function openSavePlaylist(): void {
  if (!selectedSongs.value.length) {
    message.info('请先选择歌曲')
    return
  }
  // 已有歌单列表可能来自其他页面，打开时重新读一次本地存储
  playlistStore.loadFromStorage()
  newPlaylistName.value = ''
  showSavePlaylist.value = true
}

function finishSavePlaylist(): void {
  showSavePlaylist.value = false
  newPlaylistName.value = ''
  selected.value = new Set()
  selectMode.value = false
}

function confirmSavePlaylist(): void {
  const name = newPlaylistName.value.trim()
  if (!name) {
    message.info('请输入歌单名称')
    return
  }
  try {
    const tracks = selectedSongs.value.map(trackOf)
    playlistStore.createPlaylistFromTracks(name, tracks, tracks[0]?.cover)
    finishSavePlaylist()
    message.success(`已创建歌单「${name}」（${tracks.length} 首）`)
  } catch (e) {
    message.error(e instanceof Error ? e.message : '创建歌单失败')
  }
}

/** 把选中的歌曲追加到已有歌单（自动跳过重复曲目） */
function addSelectedToPlaylist(playlistId: string): void {
  const pl = playlistStore.playlists.find((p) => p.id === playlistId)
  if (!pl) {
    message.error('歌单不存在')
    return
  }
  let added = 0
  let exists = 0
  for (const song of selectedSongs.value) {
    const r = playlistStore.addTrackToPlaylist(playlistId, trackOf(song))
    if (r === 'added') added += 1
    else if (r === 'exists') exists += 1
  }
  if (added > 0) {
    message.success(
      `已添加 ${added} 首到「${pl.name}」${exists ? `（${exists} 首已存在）` : ''}`
    )
  } else {
    message.info(`所选歌曲都已在「${pl.name}」中`)
  }
  finishSavePlaylist()
}

function removeSong(song: PlayerSong): void {
  void (async () => {
    const ok = await appDialog.confirm(`确定从设备删除「${song.title}」吗？此操作不可恢复。`, {
      title: '删除文件',
      confirmText: '删除',
      danger: true
    })
    if (!ok) return
    try {
      await window.electron.ipcRenderer.invoke('local-music:delete', [song.filePath])
      localStore.songs = localStore.songs.filter((s) => String(s.id) !== String(song.id))
      message.success('已删除')
    } catch {
      message.error('删除失败')
    }
  })()
}

// ==================== 横屏 Cover Flow（按专辑浏览） ====================

const { useCoverFlowNow } = useLibraryLayout()

interface AlbumGroup {
  key: string
  name: string
  artist: string
  cover: string
  songs: PlayerSong[]
}

/** 按「专辑 + 歌手」聚合本地歌曲：一个专辑一张封面 */
const albums = computed<AlbumGroup[]>(() => {
  const map = new Map<string, AlbumGroup>()
  for (const song of playerSongs.value) {
    const name = (song.album || '').trim() || '未知专辑'
    const key = `${name}__${song.artist}`
    let group = map.get(key)
    if (!group) {
      group = { key, name, artist: song.artist, cover: song.cover, songs: [] }
      map.set(key, group)
    }
    group.songs.push(song)
    if (!group.cover && song.cover) group.cover = song.cover
  }
  return [...map.values()].sort((a, b) => b.songs.length - a.songs.length)
})

const flowItems = computed<CoverFlowItem[]>(() =>
  albums.value.map((album) => ({
    id: album.key,
    title: album.name,
    subtitle: `${album.artist} · ${album.songs.length} 首`,
    cover: album.cover,
    badge: `${album.songs.length} TRACKS`
  }))
)

interface LocalGroup {
  key: string
  name: string
  subtitle: string
  cover: string
  songs: PlayerSong[]
}

/** 按歌手聚合（与 PC 版「歌手」页一致） */
const artistGroups = computed<LocalGroup[]>(() => {
  const map = new Map<string, PlayerSong[]>()
  for (const song of localStore.songs) {
    const name = (song.ar || []).map((a) => a.name).filter(Boolean).join(' / ') || song.artist || '未知歌手'
    const list = map.get(name)
    if (list) list.push(mapSong(song))
    else map.set(name, [mapSong(song)])
  }
  return [...map.entries()]
    .map(([name, list]) => ({
      key: `artist:${name}`,
      name,
      subtitle: `${list.length} 首歌曲`,
      cover: list.find((s) => s.cover)?.cover || '',
      songs: list
    }))
    .sort((a, b) => a.name.localeCompare(b.name, 'zh-Hans-CN'))
})

/** 按文件夹聚合（与 PC 版「文件夹」页一致） */
const folderGroups = computed<LocalGroup[]>(() => {
  const map = new Map<string, PlayerSong[]>()
  for (const song of localStore.songs) {
    const path = String(song.path || song.filePath || '')
    const clean = path.replace(/^file:\/\//, '')
    const parts = clean.split('/').filter(Boolean)
    const dir = parts.slice(0, -1).join('/') || '设备根目录'
    const list = map.get(dir)
    if (list) list.push(mapSong(song))
    else map.set(dir, [mapSong(song)])
  }
  return [...map.entries()]
    .map(([dir, list]) => {
      const parts = dir.split('/')
      return {
        key: `folder:${dir}`,
        name: parts[parts.length - 1] || dir,
        subtitle: `${list.length} 首 · ${dir}`,
        cover: list.find((s) => s.cover)?.cover || '',
        songs: list
      }
    })
    .sort((a, b) => a.name.localeCompare(b.name, 'zh-Hans-CN'))
})

const albumGroups = computed<LocalGroup[]>(() =>
  albums.value.map((album) => ({
    key: album.key,
    name: album.name,
    subtitle: `${album.artist} · ${album.songs.length} 首`,
    cover: album.cover,
    songs: album.songs
  }))
)

const currentSongId = computed(() => String(player.currentSong?.id || ''))
const allPlaylists = computed(() => playlistStore.playlists)
const hasPlaylists = computed(() => allPlaylists.value.length > 0)

const kw = computed(() => filter.value.trim().toLowerCase())
const matchGroup = (group: LocalGroup): boolean => {
  if (!kw.value) return true
  return (
    group.name.toLowerCase().includes(kw.value) ||
    group.songs.some((s) => s.title.toLowerCase().includes(kw.value) || s.artist.toLowerCase().includes(kw.value))
  )
}
const currentGroups = computed<LocalGroup[]>(() => {
  if (browseMode.value === 'albums') return albumGroups.value.filter(matchGroup)
  if (browseMode.value === 'artists') return artistGroups.value.filter(matchGroup)
  if (browseMode.value === 'folders') return folderGroups.value.filter(matchGroup)
  return []
})

const browseTabs = [
  { key: 'songs', label: '歌曲', icon: 'music' },
  { key: 'albums', label: '专辑', icon: 'disc' },
  { key: 'artists', label: '歌手', icon: 'mic' },
  { key: 'folders', label: '文件夹', icon: 'folder' }
] as const

const showGroup = ref(false)
const groupKindLabel = computed(() => {
  if (browseMode.value === 'albums') return '专辑'
  if (browseMode.value === 'artists') return '歌手'
  return '文件夹'
})
const activeGroup = ref<LocalGroup | null>(null)

function openGroup(group: LocalGroup): void {
  activeGroup.value = group
  showGroup.value = true
}

function playGroup(group = activeGroup.value): void {
  if (!group?.songs.length) return
  showGroup.value = false
  player.setPlaylistForSource('local', group.songs, true)
  player.playSongAtIndex(0)
  player.setPlayerPageShown(true)
}

function playGroupSong(song: PlayerSong): void {
  const group = activeGroup.value
  if (!group) return
  const index = group.songs.findIndex((s) => String(s.id) === String(song.id))
  showGroup.value = false
  player.setPlaylistForSource('local', group.songs, true)
  player.playSongAtIndex(Math.max(0, index))
  player.setPlayerPageShown(true)
}


const flowActive = computed(
  () => useCoverFlowNow.value && !selectMode.value && !tvState.active && albums.value.length > 0
)

/** 点击居中的专辑封面：整张专辑加入播放列表并开始播放 */
const onFlowSelect = (item: CoverFlowItem): void => {
  const album = albums.value.find((a) => a.key === item.id)
  if (!album || !album.songs.length) return
  player.setPlaylistForSource('local', album.songs, true)
  player.playSongAtIndex(0)
  player.setPlayerPageShown(true)
}

onMounted(() => {
  if (!localStore.songs.length) {
    void rescan()
  }
})
</script>

<template>
  <div class="mp-page" :class="{ 'cf-mode': flowActive }">
    <div class="mp-header mp-rise">
      <div>
        <div class="mp-title">{{ selectMode ? `已选 ${selected.size} 首` : '本地音乐' }}</div>
        <div class="mp-sub">{{ songs.length }} 首</div>
      </div>
      <div class="header-side">
        <template v-if="selectMode">
          <button class="mp-btn-icon" :class="{ 'check-active': allSelected }" @click="toggleSelectAll">
            <i :class="allSelected ? 'mgc_checkbox_fill' : 'mgc_checkbox_line'"></i>
          </button>
          <button class="mp-btn-icon" @click="toggleSelectMode">
            <i class="mgc_close_line"></i>
          </button>
        </template>
        <template v-else>
          <LayoutModeToggle />
          <button class="mp-btn-icon" title="批量管理" @click="toggleSelectMode">
            <i class="mgc_list_check_2_line"></i>
          </button>
          <button class="mp-btn-icon" @click="rescan">
            <i class="mgc_refresh_2_line"></i>
          </button>
          <button class="mp-btn-icon" @click="addDir">
            <i class="mgc_folder_3_line"></i>
          </button>
        </template>
      </div>
    </div>

    <!-- 横屏 Cover Flow：按专辑浏览本地曲库 -->
    <MobileCoverFlow
      v-if="flowActive"
      :items="flowItems"
      label="本地专辑"
      eyebrow="ALBUMS"
      :start-index="0"
      @select="onFlowSelect"
    />

    <template v-else>
    <div class="local-tabs mp-rise" style="--mp-rise-delay: 0.04s">
      <button
        v-for="tab in browseTabs"
        :key="tab.key"
        type="button"
        class="local-tab"
        :class="{ active: browseMode === tab.key }"
        :data-tv-initial="tab.key === 'songs' ? 'true' : undefined"
        @click="browseMode = tab.key"
      >
        <AppIcon :name="tab.icon" :size="15" />
        <span>{{ tab.label }}</span>
      </button>
    </div>

    <div class="filter-bar mp-rise" style="--mp-rise-delay: 0.05s">
      <div class="mp-input filter-input">
        <i class="mgc_search_line"></i>
        <input
          v-model="filter"
          :placeholder="
            browseMode === 'songs'
              ? '搜索本地歌曲'
              : browseMode === 'albums'
                ? '搜索专辑'
                : browseMode === 'artists'
                  ? '搜索歌手'
                  : '搜索文件夹'
          "
        />
      </div>
    </div>
    </template>

    <div v-if="!flowActive" class="mp-scroll" @scroll.passive="onListScroll">
      <div v-if="scanning" class="scan-loading">
        <n-spin size="medium" />
        <p>正在扫描本地音乐…</p>
      </div>

      <template v-else>
        <div v-if="browseMode !== 'songs'" class="local-group-grid mp-rise" style="--mp-rise-delay: 0.1s">
          <button
            v-for="group in currentGroups"
            :key="group.key"
            type="button"
            class="local-group-card"
            @click="openGroup(group)"
          >
            <span class="lg-cover">
              <img v-if="group.cover" :src="group.cover" alt="" loading="lazy" />
              <span v-else class="lg-cover-fallback"><AppIcon name="disc" :size="22" /></span>
              <span class="lg-play"><AppIcon name="play" :size="14" /></span>
            </span>
            <span class="lg-meta">
              <span class="lg-name">{{ group.name }}</span>
              <span class="lg-sub">{{ group.subtitle }}</span>
            </span>
          </button>
          <div v-if="!currentGroups.length" class="local-group-empty">
            <AppIcon name="disc" :size="28" />
            <p>没有匹配的{{ browseMode === 'albums' ? '专辑' : browseMode === 'artists' ? '歌手' : '文件夹' }}</p>
          </div>
        </div>

        <div class="mp-list mp-rise" style="--mp-rise-delay: 0.1s" v-if="browseMode === 'songs' && playerSongs.length">
          <div v-if="listPaddingTop" class="v-spacer" :style="{ height: listPaddingTop + 'px' }"></div>
          <MobileSongRow
            v-for="song in visiblePlayerSongs"
            :key="String(song.id)"
            :song="song"
            show-cover
            :playing="!selectMode && currentSongId === String(song.id)"
            :class="{ 'row-selected': selectMode && isSelected(song) }"
            @click="onRowClick"
            @action="selectMode ? toggleSelect(song) : removeSong(song)"
          >
            <template #action>
              <i
                v-if="selectMode"
                class="row-check"
                :class="isSelected(song) ? 'mgc_check_circle_fill checked' : 'mgc_circle_line'"
              ></i>
              <i v-else class="mgc_delete_line row-del"></i>
            </template>
          </MobileSongRow>
          <div v-if="listPaddingBottom" class="v-spacer" :style="{ height: listPaddingBottom + 'px' }"></div>
        </div>

        <n-empty
          v-else-if="browseMode === 'songs'"
          description="暂无本地音乐，点击右上角扫描"
          style="padding: 60px 0"
        />
      </template>
      <div class="mp-bottom-space" :class="{ 'batch-space': selectMode }"></div>
    </div>

    <!-- 批量操作底栏 -->
    <div v-if="selectMode" class="batch-bar">
      <button class="batch-btn" :disabled="!selected.size" @click="openSavePlaylist">
        <i class="mgc_playlist_2_line"></i>
        <span>存为歌单</span>
      </button>
      <button class="batch-btn danger" :disabled="!selected.size" @click="removeSelected">
        <i class="mgc_delete_line"></i>
        <span>删除 ({{ selected.size }})</span>
      </button>
    </div>

    <!-- 存为歌单弹层（统一使用 AppSheet：拖拽 / 返回键 / 横屏居中一致） -->
    <AppSheet
      v-model:show="showSavePlaylist"
      :title="`存为歌单（${selectedSongs.length} 首）`"
    >
      <div class="save-sheet">
      <div class="save-form">
        <div class="mp-input">
          <i class="mgc_edit_2_line"></i>
          <input v-model="newPlaylistName" placeholder="新建歌单名称" maxlength="40" />
        </div>
        <button class="mp-btn-primary save-confirm" @click="confirmSavePlaylist">新建并保存</button>
      </div>

      <div v-if="hasPlaylists" class="save-existing">
        <div class="save-divider"><span>或添加到已有歌单</span></div>
        <div class="save-pl-list">
          <div
            v-for="pl in allPlaylists"
            :key="pl.id"
            class="save-pl-row"
            @click="addSelectedToPlaylist(pl.id)"
          >
            <i :class="pl.id === 'favorite' ? 'mgc_heart_fill save-pl-heart' : 'mgc_playlist_line'"></i>
            <span class="save-pl-name">{{ pl.name }}</span>
            <span class="save-pl-count">{{ pl.tracks.length }} 首</span>
            <i class="mgc_add_line save-pl-add"></i>
          </div>
        </div>
      </div>
      <div class="sheet-bottom-space"></div>
      </div>
    </AppSheet>

    <!-- 专辑 / 歌手 / 文件夹详情 -->
    <AppSheet
      v-model:show="showGroup"
      :title="groupKindLabel"
      :subtitle="activeGroup ? `${activeGroup.songs.length} 首歌曲` : ''"
    >
      <div v-if="activeGroup" class="group-sheet">
        <div class="group-head">
          <span class="group-cover">
            <img v-if="activeGroup.cover" :src="activeGroup.cover" alt="" />
            <span v-else><AppIcon name="disc" :size="26" /></span>
          </span>
          <div class="group-head-meta">
            <strong>{{ activeGroup.name }}</strong>
            <span>{{ activeGroup.subtitle }}</span>
          </div>
          <button class="group-playall" @click="playGroup()">
            <AppIcon name="play" :size="16" />
            播放全部
          </button>
        </div>
        <div class="group-songs">
          <MobileSongRow
            v-for="song in activeGroup.songs"
            :key="String(song.id)"
            :song="song"
            show-cover
            :playing="currentSongId === String(song.id)"
            @click="playGroupSong(song)"
          />
        </div>
      </div>
    </AppSheet>
  </div>
</template>

<style scoped>
/* Cover Flow 使用透明背景，直接沿用页面主题色（不再铺深色舞台） */

.local-tabs {
  display: flex;
  gap: 8px;
  padding: 2px 20px 6px;
  overflow-x: auto;
  scrollbar-width: none;
}

.local-tabs::-webkit-scrollbar {
  display: none;
}

.local-tab {
  flex: 0 0 auto;
  height: 34px;
  padding: 0 14px;
  border: 0;
  border-radius: 999px;
  background: var(--mp-bg-secondary);
  color: var(--mp-text-2);
  display: inline-flex;
  align-items: center;
  gap: 6px;
  font-size: 13px;
  font-weight: 650;
  transition:
    background 0.16s ease,
    color 0.16s ease,
    transform 0.16s ease;
}

.local-tab:active {
  transform: scale(0.96);
}

.local-tab.active {
  background: var(--mp-primary);
  color: #fff;
  box-shadow: 0 8px 18px -12px var(--mp-primary);
}

.local-group-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 12px;
  padding: 6px 20px 0;
}

.local-group-card {
  min-width: 0;
  display: flex;
  flex-direction: column;
  align-items: stretch;
  gap: 9px;
  padding: 9px;
  border: 0;
  border-radius: 18px;
  background: var(--mp-bg-elevated);
  color: var(--mp-text);
  text-align: left;
  box-shadow: var(--mp-shadow-sm);
  transition:
    transform 0.16s cubic-bezier(0.22, 1, 0.36, 1),
    background 0.16s ease;
}

.local-group-card:active {
  transform: scale(0.97);
}

.lg-cover {
  position: relative;
  width: 100%;
  aspect-ratio: 1;
  flex: 0 0 auto;
  border-radius: 16px;
  overflow: hidden;
  background: var(--mp-bg-secondary);
}

.lg-cover img {
  width: 100%;
  height: 100%;
  object-fit: cover;
}

.lg-cover-fallback {
  width: 100%;
  height: 100%;
  display: flex;
  align-items: center;
  justify-content: center;
  color: var(--mp-text-3);
}

.lg-play {
  position: absolute;
  right: 4px;
  bottom: 4px;
  width: 22px;
  height: 22px;
  border-radius: 50%;
  background: color-mix(in srgb, var(--mp-primary) 92%, #000);
  color: #fff;
  display: flex;
  align-items: center;
  justify-content: center;
  box-shadow: 0 4px 10px -4px rgba(0, 0, 0, 0.5);
}

.lg-meta {
  min-width: 0;
  width: 100%;
  display: flex;
  flex-direction: column;
  gap: 3px;
  padding: 0 2px 2px;
}

.lg-name {
  font-size: 13.5px;
  font-weight: 650;
  line-height: 1.3;
  display: -webkit-box;
  -webkit-box-orient: vertical;
  -webkit-line-clamp: 2;
  overflow: hidden;
  min-height: 35px;
}

.lg-sub {
  font-size: 11.5px;
  color: var(--mp-text-3);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.local-group-empty {
  grid-column: 1 / -1;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 8px;
  padding: 64px 0;
  color: var(--mp-text-3);
  font-size: 13px;
}

.group-sheet {
  display: flex;
  flex-direction: column;
  gap: 14px;
  padding: 4px 18px 12px;
}

.group-head {
  display: flex;
  align-items: center;
  gap: 12px;
}

.group-cover {
  width: 62px;
  height: 62px;
  border-radius: 16px;
  overflow: hidden;
  background: var(--mp-bg-secondary);
  flex: 0 0 auto;
}

.group-cover img {
  width: 100%;
  height: 100%;
  object-fit: cover;
}

.group-head-meta {
  min-width: 0;
  flex: 1;
  display: flex;
  flex-direction: column;
  gap: 4px;
}

.group-head-meta strong {
  font-size: 16px;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.group-head-meta span {
  font-size: 12px;
  color: var(--mp-text-3);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.group-playall {
  flex: 0 0 auto;
  height: 38px;
  padding: 0 16px;
  border: 0;
  border-radius: 19px;
  background: var(--mp-primary);
  color: #fff;
  font-size: 13px;
  font-weight: 700;
  display: inline-flex;
  align-items: center;
  gap: 6px;
}

.group-songs {
  display: flex;
  flex-direction: column;
}

@media (min-width: 680px) {
  .local-group-grid {
    grid-template-columns: repeat(3, minmax(0, 1fr));
  }
}

@media (orientation: landscape) {
  .local-group-grid {
    grid-template-columns: repeat(4, minmax(0, 1fr));
  }
}

.filter-bar {
  padding: 4px 20px 8px;
}

.filter-input {
  width: 100%;
}

.scan-loading {
  display: flex;
  flex-direction: column;
  align-items: center;
  padding: 64px 0;
  gap: 14px;
  color: var(--mp-text-2);
  font-size: var(--mp-font-sub);
}

.row-del {
  color: var(--mp-text-3);
  font-size: 17px;
}

.row-check {
  font-size: 20px;
  color: var(--mp-text-3);
}

.row-check.checked {
  color: var(--mp-primary);
}

.row-selected {
  background: color-mix(in srgb, var(--mp-primary) 8%, transparent);
}

.check-active {
  color: var(--mp-primary);
}

/* ============ 批量操作底栏 ============ */
/* 竖屏需避让底部悬浮栏（迷你播放条 60 + 间隙 8 + 导航胶囊 62 + 底部偏移 12 ≈ 142px） */
.batch-bar {
  position: absolute;
  left: 16px;
  right: 16px;
  bottom: calc(96px + var(--sab, 0px));
  display: flex;
  gap: 12px;
  padding: 10px 12px;
  border-radius: var(--mp-r-lg, 28px);
  background: var(--mp-frosted-bg, rgba(255, 255, 255, 0.68));
  backdrop-filter: var(--mp-frosted-blur, blur(22px) saturate(1.8));
  -webkit-backdrop-filter: var(--mp-frosted-blur, blur(22px) saturate(1.8));
  border: 0.5px solid var(--mp-frosted-border, rgba(255, 255, 255, 0.55));
  box-shadow: var(--mp-shadow-lg, 0 16px 40px rgba(0, 0, 0, 0.14));
  z-index: 120;
}

.batch-btn {
  flex: 1;
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 6px;
  height: 40px;
  border: none;
  border-radius: 12px;
  background: var(--mp-primary);
  color: #fff;
  font-size: 14px;
  font-weight: 600;
  padding: 0;
  box-shadow: 0 4px 12px color-mix(in srgb, var(--mp-primary) 30%, transparent);
}

.batch-btn i {
  font-size: 17px;
}

.batch-btn.danger {
  color: var(--mp-danger, #ff3b30);
  background: color-mix(in srgb, var(--mp-danger, #ff3b30) 12%, transparent);
  box-shadow: none;
}

.batch-btn:disabled {
  opacity: 0.45;
}

/* 选择模式下批量栏抬高，列表底部留白同步加高 */
.batch-space {
  height: 230px !important;
}

/* ============ 存为歌单弹层 ============ */
.save-form {
  padding: 4px 20px 8px;
  display: flex;
  flex-direction: column;
  gap: 14px;
}

.save-confirm {
  height: 44px;
  font-size: 15px;
}

/* 已有歌单：分割线 + 可滚动列表 */
.save-existing {
  padding: 10px 20px 4px;
  min-height: 0;
}

.save-divider {
  display: flex;
  align-items: center;
  gap: 10px;
  margin-bottom: 10px;
  font-size: 11.5px;
  color: var(--mp-text-3);
}

.save-divider::before,
.save-divider::after {
  content: '';
  flex: 1;
  height: 0.5px;
  background: var(--mp-separator);
}

.save-pl-list {
  display: flex;
  flex-direction: column;
  gap: 6px;
  max-height: 38vh;
  overflow-y: auto;
  -webkit-overflow-scrolling: touch;
  overscroll-behavior: contain;
}

.save-pl-row {
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 12px 14px;
  border-radius: 16px;
  background: var(--mp-fill);
  color: var(--mp-text);
  font-size: 14.5px;
  transition: opacity 0.15s ease;
}

.save-pl-row:active {
  opacity: 0.7;
}

.save-pl-row > i:first-child {
  font-size: 19px;
  color: var(--mp-primary);
}

.save-pl-row > i.save-pl-heart {
  color: #ff375f;
}

.save-pl-name {
  flex: 1;
  min-width: 0;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.save-pl-count {
  font-size: 12px;
  color: var(--mp-text-3);
  flex-shrink: 0;
}

.save-pl-add {
  font-size: 18px;
  color: var(--mp-text-3);
  flex-shrink: 0;
}

/* ============ 横屏：过滤栏限宽居中，歌曲列表由全局规则双列 ============ */
@media (orientation: landscape) {
  .filter-bar {
    max-width: 720px;
    width: 100%;
    margin: 0 auto;
    box-sizing: border-box;
  }

  /* 横屏悬浮栏移至左侧，批量栏贴回底部 */
  .batch-bar {
    bottom: calc(12px + var(--sab, 0px));
  }
}
</style>
