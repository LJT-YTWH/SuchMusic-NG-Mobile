<script setup lang="ts">
import { computed } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { usePlayerStore } from '../../stores/playerStore'
import { webAudioEngine } from '../../audio/audio-engine'
import AppIcon from '../../ui/AppIcon.vue'
import defaultCover from '@renderer/assets/icon.png'

/**
 * 电视模式左侧导航栏（10-foot UI）
 * - 图标 + 文字，焦点态由全局 focus ring 强化
 * - 固定当前播放卡，遥控器按「上/下」可在导航与内容之间移动
 */
const route = useRoute()
const router = useRouter()
const player = usePlayerStore()

const navs = [
  { key: 'home', label: '首页', icon: 'home', path: '/' },
  { key: 'square', label: '发现', icon: 'compass', path: '/playlist-square' },
  { key: 'search', label: '搜索', icon: 'search', path: '/search' },
  { key: 'local', label: '本地', icon: 'folder', path: '/local' },
  { key: 'mine', label: '我的', icon: 'music', path: '/playlist' },
  { key: 'settings', label: '设置', icon: 'settings', path: '/settings' }
]

const activeKey = computed(() => {
  const name = (route.name as string) || 'home'
  if (['settings', 'settings-section'].includes(name)) return 'settings'
  if (['recent', 'playlist-detail'].includes(name)) return 'mine'
  if (['playlist-square', 'online-playlist', 'toplist'].includes(name)) return 'square'
  return name
})

const cover = computed(() => player.currentSong?.cover || defaultCover)
const title = computed(() => player.currentSong?.title || '未在播放')
const artist = computed(() => player.currentSong?.artist || '用遥控器选一首歌')

function openPlayer(): void {
  player.setPlayerPageShown(true)
}

async function togglePlay(event: Event): Promise<void> {
  event.stopPropagation()
  if (!player.currentSong) {
    openPlayer()
    return
  }
  if (player.isPlaying) {
    await webAudioEngine.pause()
    player.setPlaying(false)
  } else {
    const ok = await webAudioEngine.play()
    if (ok) player.setPlaying(true)
    else window.dispatchEvent(new CustomEvent('player:replay-current'))
  }
}
</script>

<template>
  <aside class="tv-rail">
    <div class="tvr-brand">
      <span class="tvr-logo">S</span>
      <span class="tvr-name">SuchMusic</span>
    </div>

    <nav class="tvr-nav" aria-label="主导航">
      <button
        v-for="item in navs"
        :key="item.key"
        type="button"
        class="tvr-item"
        :class="{ active: activeKey === item.key }"
        :data-tv-focusable="true"
        :data-tv-initial="activeKey === item.key ? 'true' : undefined"
        @click="router.push(item.path)"
      >
        <span class="tvr-icon"><AppIcon :name="item.icon" :size="26" /></span>
        <span class="tvr-label">{{ item.label }}</span>
      </button>
    </nav>

    <div class="tvr-spacer"></div>

    <button
      type="button"
      class="tvr-now"
      :data-tv-focusable="true"
      @click="openPlayer"
    >
      <span class="tvr-cover">
        <img :src="cover" alt="" />
      </span>
      <span class="tvr-now-meta">
        <span class="tvr-now-title">{{ title }}</span>
        <span class="tvr-now-artist">{{ artist }}</span>
      </span>
      <span class="tvr-play" @click="togglePlay">
        <AppIcon :name="player.isPlaying ? 'pause' : 'play'" :size="18" />
      </span>
    </button>
  </aside>
</template>

<style scoped>
.tv-rail {
  order: 0;
  flex-shrink: 0;
  width: calc(132px + var(--sal, 0px));
  height: 100%;
  box-sizing: border-box;
  padding: 22px 12px calc(20px + var(--sab, 0px)) calc(12px + var(--sal, 0px));
  display: flex;
  flex-direction: column;
  gap: 18px;
  background: color-mix(in srgb, var(--mp-bg) 92%, #000);
  border-right: 1px solid var(--mp-separator);
}

.tvr-brand {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 0 6px 6px;
}

.tvr-logo {
  width: 30px;
  height: 30px;
  border-radius: 10px;
  background: var(--mp-primary);
  color: #fff;
  font-size: 16px;
  font-weight: 800;
  display: flex;
  align-items: center;
  justify-content: center;
  box-shadow: 0 8px 16px -10px var(--mp-primary);
}

.tvr-name {
  font-size: 13px;
  font-weight: 750;
  letter-spacing: -0.3px;
  color: var(--mp-text);
}

.tvr-nav {
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.tvr-item {
  position: relative;
  height: 62px;
  border: 0;
  border-radius: 18px;
  background: transparent;
  color: var(--mp-text-2);
  display: flex;
  flex-direction: row;
  align-items: center;
  gap: 11px;
  padding: 0 13px;
  transition:
    background 0.16s ease,
    color 0.16s ease;
}

.tvr-item.active {
  background: var(--mp-primary-soft);
  color: var(--mp-primary);
}

.tvr-label {
  font-size: 13.5px;
  font-weight: 650;
  white-space: nowrap;
}

.tvr-spacer {
  flex: 1;
}

.tvr-now {
  border: 0;
  border-radius: 20px;
  padding: 12px 10px;
  background: var(--mp-bg-elevated);
  box-shadow: var(--mp-shadow-sm);
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 8px;
  color: var(--mp-text);
}

.tvr-cover {
  width: 84px;
  height: 84px;
  border-radius: 20px;
  overflow: hidden;
  background: var(--mp-bg-secondary);
}

.tvr-cover img {
  width: 100%;
  height: 100%;
  object-fit: cover;
}

.tvr-now-meta {
  width: 100%;
  display: flex;
  flex-direction: column;
  gap: 2px;
  min-width: 0;
}

.tvr-now-title {
  font-size: 11.5px;
  font-weight: 650;
  text-align: center;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.tvr-now-artist {
  font-size: 10px;
  color: var(--mp-text-3);
  text-align: center;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.tvr-play {
  width: 38px;
  height: 38px;
  border-radius: 12px;
  background: var(--mp-primary);
  color: #fff;
  display: flex;
  align-items: center;
  justify-content: center;
}

@media (max-height: 600px) {
  .tvr-cover {
    width: 62px;
    height: 62px;
  }

  .tvr-now-artist {
    display: none;
  }

  .tvr-item {
    height: 52px;
  }
}
</style>
