<script setup lang="ts">
import { ref, watch } from 'vue'
import { coverUrlFor } from '../utils/imageUrl'
import { useRoute, useRouter } from 'vue-router'
import { NSpin, NEmpty, useMessage } from 'naive-ui'
import { fetchAlbumDetail, type WyAlbumDetail } from '../../apis/netease'
import { mapNeteaseTrack, playSongs } from '../helpers'
import { usePlayerStore, type PlayerSong } from '../../stores/playerStore'
import MobileSongRow from '../components/MobileSongRow.vue'
import AppIcon from '../../ui/AppIcon.vue'

const route = useRoute()
const router = useRouter()
const player = usePlayerStore()
const message = useMessage()

const loading = ref(true)
const album = ref<WyAlbumDetail | null>(null)
const songs = ref<PlayerSong[]>([])

async function load(id: string): Promise<void> {
  loading.value = true
  try {
    const detail = await fetchAlbumDetail(id)
    album.value = detail
    songs.value = (detail?.songs || []).map((s) => mapNeteaseTrack(s as any))
    if (!detail) message.warning('专辑信息获取失败')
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

function goArtist(): void {
  const id = album.value?.songs?.[0]?.ar?.[0]?.id
  if (id) router.push(`/artist/${id}`)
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
    <div class="page-head">
      <button type="button" class="back-btn" aria-label="返回" @click="router.back()">
        <AppIcon name="chevron-left" :size="22" />
      </button>
      <div class="head-title">专辑</div>
      <button type="button" class="back-btn" aria-label="更多" @click="router.push('/search')">
        <AppIcon name="search" :size="19" />
      </button>
    </div>

    <div v-if="loading" class="mp-loading"><n-spin size="medium" /></div>

    <template v-else-if="album">
      <div class="album-hero">
        <img v-if="album.cover" :src="coverUrlFor(album.cover, 160)" class="album-cover" alt="" loading="lazy" decoding="async" />
        <div v-else class="album-cover placeholder"><AppIcon name="album" :size="46" /></div>
        <div class="album-info">
          <div class="album-eyebrow">ALBUM</div>
          <div class="album-title">{{ album.name }}</div>
          <button v-if="album.artist" type="button" class="album-artist" @click="goArtist">
            <AppIcon name="artist" :size="13" />
            {{ album.artist }}
          </button>
          <div class="album-meta">
            <span v-if="album.publishTime">{{ new Date(album.publishTime).toLocaleDateString('zh-CN') }}</span>
            <span>{{ songs.length }} 首</span>
          </div>
        </div>
      </div>

      <div class="album-actions">
        <button type="button" class="play-all" :disabled="!songs.length" @click="playAll">
          <AppIcon name="play" :size="17" />
          播放全部
        </button>
      </div>

      <p v-if="album.description" class="album-desc">{{ album.description }}</p>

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
      <n-empty v-else description="专辑暂无歌曲" style="padding: 60px 0" />
    </template>

    <n-empty v-else description="专辑不存在或已下架" style="padding: 80px 0" />

    <div class="mp-bottom-space"></div>
  </div>
</template>

<style scoped>
.page-head {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 8px 16px 6px;
}

.back-btn {
  width: 40px;
  height: 40px;
  border: 0;
  border-radius: 13px;
  background: var(--mp-fill);
  color: var(--mp-text);
  display: flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
}

.head-title {
  flex: 1;
  font-size: 15px;
  font-weight: 700;
  text-align: center;
}

.album-hero {
  display: flex;
  gap: 16px;
  padding: 14px 20px 6px;
  align-items: flex-end;
}

.album-cover {
  width: 136px;
  height: 136px;
  border-radius: 24px;
  object-fit: cover;
  flex-shrink: 0;
  box-shadow: 0 18px 40px -22px rgba(0, 0, 0, 0.6);
  background: var(--mp-bg-secondary);
}

.album-cover.placeholder {
  display: flex;
  align-items: center;
  justify-content: center;
  color: var(--mp-text-3);
}

.album-info {
  flex: 1;
  min-width: 0;
  padding-bottom: 4px;
}

.album-eyebrow {
  font-size: 9px;
  font-weight: 800;
  letter-spacing: 0.18em;
  color: var(--mp-primary);
}

.album-title {
  margin-top: 5px;
  font-size: 20px;
  line-height: 1.25;
  font-weight: 820;
  letter-spacing: -0.02em;
  display: -webkit-box;
  -webkit-line-clamp: 3;
  -webkit-box-orient: vertical;
  overflow: hidden;
}

.album-artist {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  margin-top: 8px;
  border: 0;
  background: transparent;
  color: var(--mp-text-2);
  font-size: 12px;
  padding: 0;
}

.album-meta {
  display: flex;
  gap: 10px;
  margin-top: 6px;
  font-size: 10.5px;
  color: var(--mp-text-3);
}

.album-actions {
  padding: 14px 20px 4px;
}

.play-all {
  display: inline-flex;
  align-items: center;
  gap: 7px;
  height: 44px;
  padding: 0 24px;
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

.album-desc {
  margin: 8px 20px 6px;
  font-size: 11.5px;
  line-height: 1.7;
  color: var(--mp-text-3);
  display: -webkit-box;
  -webkit-line-clamp: 4;
  -webkit-box-orient: vertical;
  overflow: hidden;
}

.index {
  width: 20px;
  text-align: right;
  font-size: 11px;
  color: var(--mp-text-3);
  font-variant-numeric: tabular-nums;
}

.mp-loading {
  display: flex;
  justify-content: center;
  padding: 70px;
}
</style>
