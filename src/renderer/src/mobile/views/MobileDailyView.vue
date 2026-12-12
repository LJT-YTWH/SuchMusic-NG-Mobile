<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { useRouter } from 'vue-router'
import { NSpin, NEmpty, useMessage } from 'naive-ui'
import { fetchDailySongs } from '../../apis/netease'
import { mapNeteaseTrack, playSongs } from '../helpers'
import { usePlayerStore, type PlayerSong } from '../../stores/playerStore'
import MobileSongRow from '../components/MobileSongRow.vue'
import AppIcon from '../../ui/AppIcon.vue'

const router = useRouter()
const player = usePlayerStore()
const message = useMessage()

const loading = ref(true)
const songs = ref<PlayerSong[]>([])

const today = computed(() =>
  new Date().toLocaleDateString('zh-CN', { month: 'long', day: 'numeric', weekday: 'long' })
)

const greeting = computed(() => {
  const h = new Date().getHours()
  if (h < 6) return '夜深了，来点安静的'
  if (h < 12) return '早上好，给今天开个场'
  if (h < 18) return '下午好，换换脑子'
  return '晚上好，放松一下'
})

async function load(): Promise<void> {
  loading.value = true
  try {
    const raw = await fetchDailySongs()
    songs.value = raw.map((t) => mapNeteaseTrack(t as any))
    if (!songs.value.length) message.warning('今日推荐暂时拿不到，请稍后再试')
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

onMounted(() => void load())
</script>

<template>
  <div class="mp-page">
    <div class="page-head">
      <button type="button" class="back-btn" aria-label="返回" @click="router.back()">
        <AppIcon name="chevron-left" :size="22" />
      </button>
      <div class="head-titles">
        <div class="head-eyebrow">{{ today }}</div>
        <div class="head-title">每日推荐</div>
      </div>
      <button type="button" class="back-btn" aria-label="刷新" @click="load">
        <AppIcon name="refresh" :size="19" />
      </button>
    </div>

    <div class="daily-hero mp-rise">
      <div class="hero-glow"></div>
      <div class="hero-content">
        <div class="hero-eyebrow">DAILY MIX</div>
        <div class="hero-title">{{ greeting }}</div>
        <div class="hero-sub">根据你的口味生成 · 每天 6:00 更新</div>
        <button type="button" class="hero-play" :disabled="!songs.length" @click="playAll">
          <AppIcon name="play" :size="18" />
          播放全部
          <span v-if="songs.length" class="hero-count">{{ songs.length }}</span>
        </button>
      </div>
      <div class="hero-art">
        <AppIcon name="disc" :size="72" :stroke="1.2" />
      </div>
    </div>

    <div v-if="loading" class="mp-loading"><n-spin size="medium" /></div>
    <div v-else-if="songs.length" class="mp-list">
      <MobileSongRow
        v-for="(song, i) in songs"
        :key="String(song.id)"
        :song="song"
        show-cover
        :playing="String(player.currentSong?.id) === String(song.id)"
        @click="playAt"
      >
        <template #action>
          <span class="index">{{ String(i + 1).padStart(2, '0') }}</span>
        </template>
      </MobileSongRow>
    </div>
    <n-empty v-else description="今天没有推荐，稍后再来看看" style="padding: 70px 0" />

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
  width: 42px;
  height: 42px;
  border: 0;
  border-radius: 14px;
  background: var(--mp-fill);
  color: var(--mp-text);
  display: flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
}

.head-titles {
  flex: 1;
  min-width: 0;
}

.head-eyebrow {
  font-size: 10.5px;
  color: var(--mp-text-3);
  letter-spacing: 0.04em;
}

.head-title {
  font-size: 20px;
  font-weight: 800;
  letter-spacing: -0.02em;
  margin-top: 1px;
}

.daily-hero {
  position: relative;
  margin: 12px 16px 8px;
  padding: 22px;
  border-radius: 30px;
  overflow: hidden;
  background:
    radial-gradient(120% 160% at 100% 0%, color-mix(in srgb, var(--mp-primary) 26%, transparent) 0%, transparent 55%),
    linear-gradient(140deg, color-mix(in srgb, var(--mp-primary) 12%, var(--mp-bg-elevated)), var(--mp-bg-elevated));
  box-shadow: var(--mp-shadow-md);
  display: flex;
  align-items: center;
  gap: 10px;
}

.hero-glow {
  position: absolute;
  width: 160px;
  height: 160px;
  right: -40px;
  bottom: -70px;
  border-radius: 50%;
  background: color-mix(in srgb, var(--mp-primary) 30%, transparent);
  filter: blur(38px);
  pointer-events: none;
}

.hero-content {
  position: relative;
  flex: 1;
  min-width: 0;
}

.hero-eyebrow {
  font-size: 9.5px;
  font-weight: 800;
  letter-spacing: 0.18em;
  color: var(--mp-primary);
}

.hero-title {
  margin-top: 6px;
  font-size: 20px;
  line-height: 1.28;
  font-weight: 800;
  letter-spacing: -0.02em;
}

.hero-sub {
  margin-top: 5px;
  font-size: 11px;
  color: var(--mp-text-3);
}

.hero-play {
  display: inline-flex;
  align-items: center;
  gap: 7px;
  margin-top: 16px;
  height: 42px;
  padding: 0 17px;
  border: 0;
  border-radius: 999px;
  background: var(--mp-primary);
  color: #fff;
  font-size: 13px;
  font-weight: 650;
}

.hero-play:disabled {
  opacity: 0.5;
}

.hero-count {
  min-width: 20px;
  height: 20px;
  padding: 0 5px;
  border-radius: 999px;
  background: rgba(255, 255, 255, 0.22);
  display: inline-flex;
  align-items: center;
  justify-content: center;
  font-size: 10.5px;
}

.hero-art {
  position: relative;
  width: 96px;
  height: 96px;
  border-radius: 50%;
  background: rgba(0, 0, 0, 0.3);
  color: rgba(255, 255, 255, 0.9);
  display: flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
  box-shadow: inset 0 0 0 1px rgba(255, 255, 255, 0.12);
}

.index {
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
