<script setup lang="ts">
import { ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { NSpin, NEmpty, useMessage } from 'naive-ui'
import {
  fetchArtistDetail,
  fetchArtistSongs,
  fetchArtistAlbums,
  type WyArtistDetail,
  type WyAlbumSummary
} from '../../apis/netease'
import { mapNeteaseTrack, playSongs } from '../helpers'
import { usePlayerStore, type PlayerSong } from '../../stores/playerStore'
import MobileSongRow from '../components/MobileSongRow.vue'
import MobileCover from '../components/MobileCover.vue'
import AppIcon from '../../ui/AppIcon.vue'

const route = useRoute()
const router = useRouter()
const player = usePlayerStore()
const message = useMessage()

const loading = ref(true)
const artist = ref<WyArtistDetail | null>(null)
const songs = ref<PlayerSong[]>([])
const albums = ref<WyAlbumSummary[]>([])
const tab = ref<'songs' | 'albums'>('songs')

async function load(id: string): Promise<void> {
  loading.value = true
  try {
    const [detail, rawSongs, rawAlbums] = await Promise.all([
      fetchArtistDetail(id),
      fetchArtistSongs(id),
      fetchArtistAlbums(id, 30)
    ])
    artist.value = detail
    songs.value = rawSongs.map((s) => mapNeteaseTrack(s as any))
    albums.value = rawAlbums
    if (!detail && !rawSongs.length) message.warning('歌手信息获取失败')
  } catch (e) {
    message.error(e instanceof Error ? e.message : '加载失败')
  } finally {
    loading.value = false
  }
}

function playAll(): void {
  if (songs.value.length) playSongs(songs.value, 0, 'search')
}

function playAt(song: PlayerSong): void {
  const idx = songs.value.findIndex((s) => String(s.id) === String(song.id))
  playSongs(songs.value, idx, 'search')
}

function openAlbum(a: WyAlbumSummary): void {
  router.push(`/album/${a.id}`)
}

watch(
  () => route.params.id,
  (id) => {
    if (id) void load(String(id))
  },
  { immediate: true }
)
</script>

<template>
  <div class="mp-page">
    <div class="artist-hero">
      <div class="hero-bg" :style="artist?.avatar ? { backgroundImage: `url(${artist.avatar})` } : undefined"></div>
      <div class="hero-mask"></div>
      <div class="hero-top">
        <button type="button" class="round-btn" aria-label="返回" @click="router.back()">
          <AppIcon name="chevron-left" :size="22" />
        </button>
        <button type="button" class="round-btn" aria-label="搜索" @click="router.push('/search')">
          <AppIcon name="search" :size="19" />
        </button>
      </div>

      <div class="hero-body">
        <div class="artist-avatar">
          <img v-if="artist?.avatar" :src="artist.avatar" alt="" />
          <AppIcon v-else name="artist" :size="42" />
        </div>
        <div class="artist-meta">
          <div class="artist-eyebrow">ARTIST</div>
          <div class="artist-name">{{ artist?.name || '歌手' }}</div>
          <div class="artist-stats">
            <span v-if="artist?.musicSize">{{ artist.musicSize }} 首单曲</span>
            <span v-if="artist?.albumSize">{{ artist.albumSize }} 张专辑</span>
            <span v-if="artist?.mvSize">{{ artist.mvSize }} 支 MV</span>
          </div>
        </div>
      </div>
    </div>

    <div v-if="loading" class="mp-loading"><n-spin size="medium" /></div>

    <template v-else>
      <div class="artist-actions">
        <button type="button" class="play-all" :disabled="!songs.length" @click="playAll">
          <AppIcon name="play" :size="17" />
          播放热门
        </button>
        <button type="button" class="ghost-btn" @click="router.push(`/search?q=${encodeURIComponent(artist?.name || '')}`)">
          <AppIcon name="search" :size="16" />
          找相似
        </button>
      </div>

      <p v-if="artist?.briefDesc" class="artist-bio">{{ artist.briefDesc }}</p>

      <div class="mp-segment artist-tabs">
        <span class="seg-item" :class="{ active: tab === 'songs' }" @click="tab = 'songs'">热门歌曲</span>
        <span class="seg-item" :class="{ active: tab === 'albums' }" @click="tab = 'albums'">专辑 {{ albums.length }}</span>
      </div>

      <template v-if="tab === 'songs'">
        <div v-if="songs.length" class="mp-list">
          <MobileSongRow
            v-for="(song, i) in songs"
            :key="String(song.id)"
            :song="song"
            show-cover
            :playing="String(player.currentSong?.id) === String(song.id)"
            @click="playAt"
          >
            <template #action>
              <span class="index">{{ i + 1 }}</span>
            </template>
          </MobileSongRow>
        </div>
        <n-empty v-else description="暂无热门歌曲" style="padding: 60px 0" />
      </template>

      <template v-else>
        <div v-if="albums.length" class="album-grid">
          <div v-for="a in albums" :key="a.id" class="album-card" @click="openAlbum(a)">
            <MobileCover :src="a.cover" :size="96" class="album-cover" />
            <div class="album-name">{{ a.name }}</div>
            <div class="album-sub">
              {{ a.size ? `${a.size} 首` : '' }}
              <template v-if="a.publishTime"> · {{ new Date(a.publishTime).getFullYear() }}</template>
            </div>
          </div>
        </div>
        <n-empty v-else description="暂无专辑" style="padding: 60px 0" />
      </template>
    </template>

    <div class="mp-bottom-space"></div>
  </div>
</template>

<style scoped>
.artist-hero {
  position: relative;
  min-height: 250px;
  overflow: hidden;
  border-radius: 0 0 34px 34px;
}

.hero-bg {
  position: absolute;
  inset: -20px;
  background-size: cover;
  background-position: center;
  filter: blur(26px) saturate(1.2);
  transform: scale(1.15);
  opacity: 0.55;
}

.hero-mask {
  position: absolute;
  inset: 0;
  background: linear-gradient(180deg, rgba(0, 0, 0, 0.12) 0%, rgba(0, 0, 0, 0.35) 55%, var(--mp-bg) 100%);
}

.hero-top {
  position: relative;
  display: flex;
  justify-content: space-between;
  padding: 10px 16px;
}

.round-btn {
  width: 40px;
  height: 40px;
  border: 0;
  border-radius: 50%;
  background: rgba(0, 0, 0, 0.32);
  color: #fff;
  backdrop-filter: blur(12px);
  display: flex;
  align-items: center;
  justify-content: center;
}

.hero-body {
  position: relative;
  display: flex;
  align-items: flex-end;
  gap: 16px;
  padding: 34px 20px 18px;
  color: #fff;
}

.artist-avatar {
  width: 92px;
  height: 92px;
  border-radius: 50%;
  overflow: hidden;
  background: rgba(255, 255, 255, 0.15);
  display: flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
  box-shadow: 0 12px 28px -12px rgba(0, 0, 0, 0.6);
}

.artist-avatar img {
  width: 100%;
  height: 100%;
  object-fit: cover;
}

.artist-meta {
  flex: 1;
  min-width: 0;
}

.artist-eyebrow {
  font-size: 9px;
  font-weight: 800;
  letter-spacing: 0.2em;
  opacity: 0.7;
}

.artist-name {
  margin-top: 3px;
  font-size: 26px;
  font-weight: 850;
  letter-spacing: -0.03em;
  text-shadow: 0 2px 18px rgba(0, 0, 0, 0.3);
}

.artist-stats {
  display: flex;
  flex-wrap: wrap;
  gap: 10px;
  margin-top: 8px;
  font-size: 11px;
  opacity: 0.8;
}

.artist-actions {
  display: flex;
  gap: 10px;
  padding: 16px 20px 6px;
}

.play-all {
  display: inline-flex;
  align-items: center;
  gap: 7px;
  height: 44px;
  padding: 0 22px;
  border: 0;
  border-radius: 999px;
  background: var(--mp-primary);
  color: #fff;
  font-size: 13.5px;
  font-weight: 650;
}

.play-all:disabled {
  opacity: 0.5;
}

.ghost-btn {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  height: 44px;
  padding: 0 18px;
  border: 0;
  border-radius: 999px;
  background: var(--mp-fill);
  color: var(--mp-text-2);
  font-size: 13px;
  font-weight: 600;
}

.artist-bio {
  margin: 8px 20px 2px;
  color: var(--mp-text-3);
  font-size: 11.5px;
  line-height: 1.7;
  display: -webkit-box;
  -webkit-line-clamp: 3;
  -webkit-box-orient: vertical;
  overflow: hidden;
}

.artist-tabs {
  margin-top: 8px;
}

.album-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 16px 12px;
  padding: 12px 20px;
}

@media (min-width: 680px) {
  .album-grid {
    grid-template-columns: repeat(3, minmax(0, 1fr));
  }
}

.album-card {
  min-width: 0;
}

.album-cover {
  width: 100%;
  aspect-ratio: 1;
  border-radius: 18px;
  box-shadow: var(--mp-shadow-sm);
}

.album-name {
  margin-top: 8px;
  font-size: 12.5px;
  font-weight: 600;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.album-sub {
  margin-top: 2px;
  font-size: 10.5px;
  color: var(--mp-text-3);
}

.index {
  width: 20px;
  text-align: right;
  font-size: 11px;
  font-variant-numeric: tabular-nums;
  color: var(--mp-text-3);
}

.mp-loading {
  display: flex;
  justify-content: center;
  padding: 54px;
}
</style>
