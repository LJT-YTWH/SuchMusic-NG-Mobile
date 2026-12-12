<script setup lang="ts">
import { computed } from 'vue'
import { useRouter } from 'vue-router'
import { usePlayerStore } from '../../stores/playerStore'
import { usePlaylistStore } from '../../stores/playlistStore'
import { useV2PluginStore } from '../../stores/v2PluginStore'
import { formatDuration } from '../helpers'
import AppIcon from '../../ui/AppIcon.vue'

const router = useRouter()
const player = usePlayerStore()
const playlistStore = usePlaylistStore()
const v2Store = useV2PluginStore()

const records = computed(() => player.playHistory || [])
const totalPlays = computed(() => records.value.length)
const uniqueSongs = computed(() => new Set(records.value.map((r) => `${r.source || ''}:${r.songId}`)).size)
const totalMs = computed(() => records.value.reduce((sum, r) => sum + (r.durationMs || 0), 0))

const topArtists = computed(() => {
  const map = new Map<string, number>()
  for (const r of records.value) {
    const name = r.artist || '未知歌手'
    map.set(name, (map.get(name) || 0) + 1)
  }
  return [...map.entries()].sort((a, b) => b[1] - a[1]).slice(0, 6).map(([name, count]) => ({ name, count }))
})

const topSongs = computed(() => {
  const map = new Map<string, { title: string; artist: string; count: number }>()
  for (const r of records.value) {
    const key = `${r.source || ''}:${r.songId}`
    const item = map.get(key)
    if (item) item.count++
    else map.set(key, { title: r.title, artist: r.artist, count: 1 })
  }
  return [...map.values()].sort((a, b) => b.count - a.count).slice(0, 6)
})

const week = computed(() => {
  const days: { label: string; date: string; count: number }[] = []
  const now = new Date()
  for (let i = 6; i >= 0; i--) {
    const d = new Date(now)
    d.setDate(now.getDate() - i)
    const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
    const count = records.value.filter((r) => {
      const rd = new Date(r.timestamp)
      return rd.getFullYear() === d.getFullYear() && rd.getMonth() === d.getMonth() && rd.getDate() === d.getDate()
    }).length
    days.push({ label: ['日', '一', '二', '三', '四', '五', '六'][d.getDay()], date: key, count })
  }
  return days
})

const maxWeek = computed(() => Math.max(1, ...week.value.map((d) => d.count)))
const weeklyPlays = computed(() => week.value.reduce((n, d) => n + d.count, 0))
</script>

<template>
  <div class="mp-page">
    <div class="page-head">
      <button type="button" class="back-btn" aria-label="返回" @click="router.back()">
        <AppIcon name="chevron-left" :size="22" />
      </button>
      <div>
        <div class="head-eyebrow">INSIGHTS</div>
        <div class="head-title">聆听统计</div>
      </div>
    </div>

    <div class="stat-grid">
      <div class="stat-card primary">
        <AppIcon name="headphones" :size="20" />
        <div class="stat-value">{{ totalPlays }}</div>
        <div class="stat-label">累计播放</div>
      </div>
      <div class="stat-card">
        <AppIcon name="music" :size="20" />
        <div class="stat-value">{{ uniqueSongs }}</div>
        <div class="stat-label">不同歌曲</div>
      </div>
      <div class="stat-card">
        <AppIcon name="timer" :size="20" />
        <div class="stat-value">{{ formatDuration(totalMs) || '0:00' }}</div>
        <div class="stat-label">累计时长</div>
      </div>
      <div class="stat-card">
        <AppIcon name="list" :size="20" />
        <div class="stat-value">{{ playlistStore.playlists.length }}</div>
        <div class="stat-label">自建歌单</div>
      </div>
    </div>

    <div class="week-card">
      <div class="week-head">
        <div>
          <div class="week-title">最近 7 天</div>
          <div class="week-sub">本周播放 {{ weeklyPlays }} 次</div>
        </div>
        <AppIcon name="stats" :size="20" class="week-ic" />
      </div>
      <div class="bars">
        <div v-for="d in week" :key="d.date" class="bar-col">
          <div class="bar-track">
            <div class="bar-fill" :class="{ zero: d.count === 0 }" :style="{ height: `${Math.max(6, (d.count / maxWeek) * 100)}%` }"></div>
          </div>
          <div class="bar-label">{{ d.label }}</div>
        </div>
      </div>
    </div>

    <template v-if="topArtists.length">
      <div class="mp-section"><span class="mp-section-title">最常听歌手</span></div>
      <div class="artist-list">
        <div v-for="(a, i) in topArtists" :key="a.name" class="artist-row">
          <span class="artist-rank" :class="{ top: i < 3 }">{{ i + 1 }}</span>
          <div class="artist-avatar"><AppIcon name="artist" :size="17" /></div>
          <span class="artist-name">{{ a.name }}</span>
          <span class="artist-count">{{ a.count }} 次</span>
        </div>
      </div>
    </template>

    <template v-if="topSongs.length">
      <div class="mp-section"><span class="mp-section-title">循环最多</span></div>
      <div class="song-list">
        <div v-for="(s, i) in topSongs" :key="`${s.title}-${i}`" class="song-row">
          <span class="song-rank">{{ i + 1 }}</span>
          <div class="song-main">
            <div class="song-title">{{ s.title }}</div>
            <div class="song-artist">{{ s.artist }}</div>
          </div>
          <span class="song-count">{{ s.count }}×</span>
        </div>
      </div>
    </template>

    <div v-if="!records.length" class="stats-empty">
      <AppIcon name="stats" :size="34" />
      <div class="empty-title">还没有播放记录</div>
      <div class="empty-sub">听几首歌，这里就会长出你的音乐画像</div>
      <button type="button" class="empty-cta" @click="router.push('/daily')">
        <AppIcon name="sparkles" :size="16" />
        去听每日推荐
      </button>
    </div>

    <div class="mp-section"><span class="mp-section-title">音源生态</span></div>
    <div class="eco-card">
      <div class="eco-item">
        <span class="eco-value">{{ v2Store.plugins.length }}</span>
        <span class="eco-label">拓展音源</span>
      </div>
      <div class="eco-sep"></div>
      <div class="eco-item">
        <span class="eco-value">{{ v2Store.sourceOptions.length }}</span>
        <span class="eco-label">可用搜索源</span>
      </div>
      <div class="eco-sep"></div>
      <div class="eco-item">
        <span class="eco-value">{{ playlistStore.playlists.reduce((n, p) => n + p.tracks.length, 0) }}</span>
        <span class="eco-label">收藏曲目</span>
      </div>
    </div>

    <div class="mp-bottom-space"></div>
  </div>
</template>

<style scoped>
.page-head {
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 8px 18px 4px;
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

.head-eyebrow {
  font-size: 9px;
  font-weight: 800;
  letter-spacing: 0.18em;
  color: var(--mp-primary);
}

.head-title {
  font-size: 22px;
  font-weight: 850;
  letter-spacing: -0.03em;
  margin-top: 1px;
}

.stat-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 10px;
  padding: 14px 18px 0;
}

.stat-card {
  padding: 16px;
  border-radius: 22px;
  background: var(--mp-bg-elevated);
  box-shadow: var(--mp-shadow-sm);
  color: var(--mp-text-2);
}

.stat-card.primary {
  background:
    radial-gradient(120% 160% at 100% 0%, color-mix(in srgb, var(--mp-primary) 24%, transparent), transparent 60%),
    var(--mp-bg-elevated);
  color: var(--mp-primary);
}

.stat-value {
  margin-top: 10px;
  font-size: 24px;
  font-weight: 820;
  letter-spacing: -0.03em;
  color: var(--mp-text);
  font-variant-numeric: tabular-nums;
}

.stat-label {
  margin-top: 2px;
  font-size: 10.5px;
  color: var(--mp-text-3);
}

.week-card {
  margin: 12px 18px 0;
  padding: 18px;
  border-radius: 26px;
  background: var(--mp-bg-elevated);
  box-shadow: var(--mp-shadow-sm);
}

.week-head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
}

.week-title {
  font-size: 14px;
  font-weight: 700;
}

.week-sub {
  margin-top: 3px;
  font-size: 10.5px;
  color: var(--mp-text-3);
}

.week-ic {
  color: var(--mp-primary);
  opacity: 0.8;
}

.bars {
  display: flex;
  align-items: flex-end;
  gap: 10px;
  height: 120px;
  margin-top: 16px;
}

.bar-col {
  flex: 1;
  height: 100%;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 6px;
}

.bar-track {
  flex: 1;
  width: 100%;
  border-radius: 8px;
  background: var(--mp-fill);
  display: flex;
  align-items: flex-end;
  overflow: hidden;
}

.bar-fill {
  width: 100%;
  border-radius: 8px;
  background: linear-gradient(180deg, color-mix(in srgb, var(--mp-primary) 75%, #fff), var(--mp-primary));
  transition: height 0.45s cubic-bezier(0.32, 0.72, 0.35, 1);
}

.bar-fill.zero {
  background: var(--mp-fill-strong);
}

.bar-label {
  font-size: 10px;
  color: var(--mp-text-3);
}

.artist-list,
.song-list {
  margin: 0 18px;
  border-radius: 22px;
  background: var(--mp-bg-elevated);
  box-shadow: var(--mp-shadow-sm);
  overflow: hidden;
}

.artist-row,
.song-row {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 10px 14px;
  border-bottom: 0.5px solid var(--mp-separator);
}

.artist-row:last-child,
.song-row:last-child {
  border-bottom: 0;
}

.artist-rank {
  width: 18px;
  text-align: center;
  font-size: 12px;
  font-weight: 700;
  color: var(--mp-text-3);
}

.artist-rank.top {
  color: var(--mp-primary);
}

.artist-avatar {
  width: 32px;
  height: 32px;
  border-radius: 50%;
  background: var(--mp-fill);
  color: var(--mp-text-3);
  display: flex;
  align-items: center;
  justify-content: center;
}

.artist-name {
  flex: 1;
  min-width: 0;
  font-size: 12.5px;
  font-weight: 550;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.artist-count {
  font-size: 10.5px;
  color: var(--mp-text-3);
}

.song-rank {
  width: 18px;
  text-align: center;
  font-size: 11px;
  color: var(--mp-text-3);
  font-variant-numeric: tabular-nums;
}

.song-main {
  flex: 1;
  min-width: 0;
}

.song-title {
  font-size: 12.5px;
  font-weight: 600;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.song-artist {
  margin-top: 2px;
  font-size: 10px;
  color: var(--mp-text-3);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.song-count {
  font-size: 10.5px;
  font-weight: 650;
  color: var(--mp-primary);
}

.stats-empty {
  margin: 16px 18px 0;
  padding: 28px 18px;
  border-radius: 26px;
  background: var(--mp-bg-elevated);
  box-shadow: var(--mp-shadow-sm);
  text-align: center;
  color: var(--mp-text-3);
}

.empty-title {
  margin-top: 10px;
  font-size: 14px;
  font-weight: 650;
  color: var(--mp-text-2);
}

.empty-sub {
  margin-top: 4px;
  font-size: 11px;
}

.empty-cta {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  margin-top: 14px;
  height: 40px;
  padding: 0 18px;
  border: 0;
  border-radius: 999px;
  background: var(--mp-primary);
  color: #fff;
  font-size: 12.5px;
  font-weight: 650;
}

.eco-card {
  display: flex;
  align-items: center;
  margin: 0 18px;
  padding: 16px 10px;
  border-radius: 22px;
  background: var(--mp-bg-elevated);
  box-shadow: var(--mp-shadow-sm);
}

.eco-item {
  flex: 1;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 3px;
}

.eco-value {
  font-size: 18px;
  font-weight: 800;
  color: var(--mp-text);
}

.eco-label {
  font-size: 10px;
  color: var(--mp-text-3);
}

.eco-sep {
  width: 0.5px;
  height: 26px;
  background: var(--mp-separator);
}
</style>
