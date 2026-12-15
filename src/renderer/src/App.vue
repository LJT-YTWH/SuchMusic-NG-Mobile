<script setup lang="ts">
import { ref, onMounted, computed, watch, shallowRef } from 'vue'
import { useRoute } from 'vue-router'
import {
  NConfigProvider,
  NGlobalStyle,
  NMessageProvider,
  NDialogProvider,
  NButton,
  NCard,
  NTag,
  NCode,
  NSpin
} from 'naive-ui'
// 代码高亮仅桌面端调试卡需要，按需加载，避免把 1MB 的 highlight.js 打进移动端首包
import { themeOverridesRef, setPrimaryColor } from './themes'
import { isNativeMobile } from './platform'
import { updateMediaMetadata, updateMediaPlayback } from './platform/mobile/mediaSession'
import { useSettingsStore } from './stores/settingsStore'
import { usePlayerStore } from './stores/playerStore'
import { useAutoNaiveTheme } from './themes/autoNaiveTheme'
import { installUiSkin } from './ui/useUiSkin'
import AppDialogHost from './ui/dialog/AppDialogHost.vue'
import {
  runSnowdropTransformTest,
  runSnowdropTransformFromFile,
  runSnowdropLoadAllPlugins,
  type SnowdropTransformTestResult
} from './apis/snowdrop-transform'

// 初始化主题主色为默认值，后续由设置中的主题色控制
setPrimaryColor('#2C8EFD')

// 从设置中读取用户配置的主题色并应用
const settingsStore = useSettingsStore()
if (settingsStore.appearance.customThemeColor) {
  setPrimaryColor(settingsStore.appearance.customThemeColor)
}

const { theme } = useAutoNaiveTheme()
// 安装多皮肤系统：把 UI 风格 / 强调色 / 性能模式 / 电视模式同步到 <html data-*>
installUiSkin()

const route = useRoute()
const isDesktopLyric = computed(() => route.name === 'desktop-lyric')

// 代码高亮仅桌面端“落雪插件调试”卡片使用；移动端不加载 highlight.js（约 1MB）
const hljs = shallowRef<any>(null)
if (!isNativeMobile) {
  void import('highlight.js').then((mod) => {
    hljs.value = mod.default
  })
}

const playerStore = usePlayerStore()

// 初始化时恢复播放器状态
playerStore.loadPlayerState()

// 监听关键状态变化并保存
watch(
  () => [
    playerStore.currentSong?.id,
    playerStore.playMode,
    playerStore.volume,
    playerStore.playlist.length, // 仅监听长度变化，避免频繁触发
    playerStore.playlistSource
  ],
  () => {
    playerStore.savePlayerState()
  }
)

// 定期保存播放进度（每 5 秒一次），并在暂停/停止时立即保存
let saveInterval: ReturnType<typeof setInterval> | null = null
watch(
  () => playerStore.isPlaying,
  (playing) => {
    if (playing) {
      // 开始播放，启动定时保存
      if (saveInterval) clearInterval(saveInterval)
      saveInterval = setInterval(() => {
        // 只写一个几十字节的进度对象，不再每 5 秒序列化整份歌单
        playerStore.savePlayerPosition()
      }, 5000)
    } else {
      // 停止播放，清除定时器并立即保存一次
      if (saveInterval) {
        clearInterval(saveInterval)
        saveInterval = null
      }
      playerStore.savePlayerState()
    }
  },
  { immediate: true }
)

onMounted(() => {
  if (!isDesktopLyric.value) {
    window.electron.ipcRenderer.on('player:control', (_, action: string) => {
      // 媒体通知/灵动岛进度拖拽：seekto:<毫秒>
      if (typeof action === 'string' && action.startsWith('seekto:')) {
        const pos = Number(action.slice(7))
        if (Number.isFinite(pos) && pos >= 0) {
          import('./audio/audio-engine').then(({ webAudioEngine }) => {
            webAudioEngine.seek(pos)
          })
        }
        return
      }
      switch (action) {
        case 'play':
          if (!playerStore.isPlaying) {
            import('./audio/audio-engine').then(async ({ webAudioEngine }) => {
              if (playerStore.currentSong) {
                const ok = await webAudioEngine.play()
                if (ok) playerStore.setPlaying(true)
                else window.dispatchEvent(new CustomEvent('player:replay-current'))
              }
            })
          }
          break
        case 'pause':
          if (playerStore.isPlaying) {
            import('./audio/audio-engine').then(async ({ webAudioEngine }) => {
              await webAudioEngine.pause()
              playerStore.setPlaying(false)
            })
          }
          break
        case 'toggle':
          import('./audio/audio-engine').then(async ({ webAudioEngine }) => {
            if (playerStore.isPlaying) {
              await webAudioEngine.pause()
              playerStore.setPlaying(false)
            } else if (playerStore.currentSong) {
              const ok = await webAudioEngine.play()
              if (ok) playerStore.setPlaying(true)
              else window.dispatchEvent(new CustomEvent('player:replay-current'))
            }
          })
          break
        case 'next':
          playerStore.playNext()
          break
        case 'prev':
          playerStore.playPrev()
          break
        case 'toggle-lock':
          settingsStore.playback.desktopLyricsLocked = !settingsStore.playback.desktopLyricsLocked
          break
      }
    })
  }
})

// 移动端：同步系统媒体通知（锁屏/通知栏控制）
if (isNativeMobile) {
  watch(
    () => playerStore.currentSong,
    (song) => {
      if (song) {
        void updateMediaMetadata({
          title: song.title || '',
          artist: song.artist || '',
          album: song.album || '',
          coverUrl: song.cover || '',
          durationMs: song.durationMs ?? 0
        })
      }
    },
    { immediate: true, deep: false }
  )
  watch(
    () => [playerStore.isPlaying, playerStore.currentSong?.durationMs] as const,
    () => {
      void updateMediaPlayback({
        playing: playerStore.isPlaying,
        positionMs: playerStore.positionMs,
        durationMs: playerStore.currentSong?.durationMs ?? 0
      })
    },
    { immediate: true }
  )
  // 定期同步进度（用于通知栏进度显示）
  setInterval(() => {
    if (playerStore.isPlaying) {
      void updateMediaPlayback({
        playing: true,
        positionMs: playerStore.positionMs,
        durationMs: playerStore.currentSong?.durationMs ?? 0
      })
    }
  }, 5000)
}

const testingSnowdrop = ref(false)
const snowdropResults = ref<SnowdropTransformTestResult[]>([])
const snowdropError = ref<string | null>(null)

// 触发落雪插件转换测试
const handleTestSnowdrop = async () => {
  testingSnowdrop.value = true
  snowdropError.value = null
  try {
    const result = await runSnowdropTransformTest()
    // 移除之前的测试结果（假设没有文件路径的是测试结果）
    snowdropResults.value = snowdropResults.value.filter((r) => r.filePath)
    snowdropResults.value.unshift(result) // 添加到开头

    // 在渲染进程控制台输出详细调试信息
    console.group('[SnowdropTest] 渲染进程结果')
    console.log('meta:', result.meta)
    console.log('type:', result.type)
    console.log('stats:', result.stats)
    console.log('sources:', result.sources)
    console.log('runtimeLogs:', result.runtimeLogs)
    if (result.warnings.length) {
      console.warn('warnings:', result.warnings)
    }
    if (result.errors.length) {
      console.error('errors:', result.errors)
    }
    if (result.logs.length) {
      console.log('logs:')
      for (const log of result.logs) {
        console.log('  ', log)
      }
    }
    console.groupEnd()
  } catch (e: any) {
    snowdropError.value = e && e.message ? String(e.message) : String(e)
  } finally {
    testingSnowdrop.value = false
  }
}

// 从本地选择落雪插件文件并解析
const handlePickSnowdropFile = async () => {
  testingSnowdrop.value = true
  snowdropError.value = null
  try {
    const { canceled, results, errors } = await runSnowdropTransformFromFile()
    if (canceled) {
      return
    }

    if (errors && errors.length) {
      snowdropError.value = errors.join('\n')
    }

    if (results && results.length) {
      // 合并结果，避免重复（基于 filePath）
      const existingPaths = new Set(snowdropResults.value.map((r) => r.filePath).filter(Boolean))
      for (const res of results) {
        if (res.filePath && !existingPaths.has(res.filePath)) {
          snowdropResults.value.push(res)
          existingPaths.add(res.filePath)
        }
      }
    }

    // 在渲染进程控制台输出详细调试信息
    console.group('[SnowdropTest] 本地文件解析结果')
    console.log('results:', results)
    console.groupEnd()
  } catch (e: any) {
    snowdropError.value = e && e.message ? String(e.message) : String(e)
  } finally {
    testingSnowdrop.value = false
  }
}

// 打开音源设置页（通过全局事件唤起设置弹窗并跳转到音源分组）
const handleOpenSourceSettings = () => {
  window.dispatchEvent(
    new CustomEvent('open-settings', {
      detail: {
        section: 'source',
        settingKey: 'source.plugins'
      }
    })
  )
}

// 移动端：初始化逐字歌词服务（切歌自动应用/生成）
if (isNativeMobile) {
  void import('./utils/karaoke/karaokeService').then((m) => m.initKaraokeService())
}

// 自动加载所有插件
onMounted(async () => {
  try {
    const { canceled, results, errors } = await runSnowdropLoadAllPlugins()
    if (!canceled && results && results.length) {
      snowdropResults.value = results
      // 自动打开音源设置面板以展示加载结果
      // showSourceSettings.value = true
      console.log('[AutoLoad] Successfully loaded plugins:', results.length)
    }
    if (errors && errors.length) {
      console.error('[AutoLoad] Errors:', errors)
    }
  } catch (err) {
    console.error('[AutoLoad] Failed to load plugins:', err)
  }
})
</script>

<template>
  <n-config-provider :theme="isDesktopLyric ? null : theme" :theme-overrides="themeOverridesRef" :hljs="hljs">
    <n-global-style v-if="!isDesktopLyric" />
    <n-message-provider>
      <n-dialog-provider>
        <router-view />
        <AppDialogHost v-if="isNativeMobile" />
        <div class="snowdrop-test-panel">
          <n-card size="small" title="落雪音源插件调试">
            <div class="snowdrop-test-header">
              <n-button
                type="primary"
                size="small"
                :loading="testingSnowdrop"
                @click="handleTestSnowdrop"
              >
                测试落雪音源插件
              </n-button>
              <n-button size="small" :loading="testingSnowdrop" @click="handlePickSnowdropFile">
                从文件解析落雪插件
              </n-button>
              <n-button size="small" tertiary @click="handleOpenSourceSettings">
                打开音源设置
              </n-button>
              <n-tag
                v-if="snowdropResults.length"
                :type="snowdropResults[0].errors.length ? 'error' : 'success'"
                size="small"
              >
                {{ snowdropResults[0].errors.length ? '存在错误' : '转换成功' }}
              </n-tag>
            </div>
            <div v-if="snowdropError" class="snowdrop-test-error">
              {{ snowdropError }}
            </div>
            <div v-else-if="testingSnowdrop" class="snowdrop-test-loading">
              <n-spin size="small"> 正在执行转换与基准测试... </n-spin>
            </div>
            <template v-else-if="snowdropResults.length">
              <div class="snowdrop-meta">
                <div v-if="snowdropResults[0].filePath">
                  文件：{{ snowdropResults[0].filePath }}
                </div>
                <div>名称：{{ snowdropResults[0].meta.name }}</div>
                <div>版本：{{ snowdropResults[0].meta.version }}</div>
                <div>作者：{{ snowdropResults[0].meta.author }}</div>
                <div v-if="snowdropResults[0].meta.description">
                  描述：{{ snowdropResults[0].meta.description }}
                </div>
              </div>
              <div class="snowdrop-stats">
                <div>
                  单次转换耗时：{{ snowdropResults[0].stats.singleDurationMs.toFixed(3) }} ms
                </div>
                <div>
                  1000 次总耗时：{{ snowdropResults[0].stats.batchDurationMs.toFixed(3) }} ms
                </div>
                <div>平均耗时：{{ snowdropResults[0].stats.averageMs.toFixed(4) }} ms/次</div>
                <div>
                  估算内存变化：{{ snowdropResults[0].stats.estimatedMemoryDeltaMb.toFixed(2) }} MB
                </div>
              </div>
              <div
                v-if="snowdropResults[0].sources && snowdropResults[0].sources.length"
                class="snowdrop-sources"
              >
                <strong>音源列表：</strong>
                <ul>
                  <li v-for="src in snowdropResults[0].sources" :key="src.id">
                    {{ src.id }}（{{ src.name }}）- 质量：{{ src.qualities.join(', ') || '无' }}
                  </li>
                </ul>
              </div>
              <div class="snowdrop-logs">
                <div v-if="snowdropResults[0].warnings.length">
                  <strong>告警：</strong>
                  <ul>
                    <li v-for="(w, idx) in snowdropResults[0].warnings" :key="`w-${idx}`">
                      {{ w }}
                    </li>
                  </ul>
                </div>
                <div v-if="snowdropResults[0].errors.length">
                  <strong>错误：</strong>
                  <ul>
                    <li v-for="(err, idx) in snowdropResults[0].errors" :key="`e-${idx}`">
                      {{ err }}
                    </li>
                  </ul>
                </div>
                <div v-if="snowdropResults[0].logs.length">
                  <strong>日志：</strong>
                  <ul>
                    <li v-for="(log, idx) in snowdropResults[0].logs" :key="`l-${idx}`">
                      {{ log }}
                    </li>
                  </ul>
                </div>
                <div v-if="snowdropResults[0].runtimeLogs && snowdropResults[0].runtimeLogs.length">
                  <strong>插件输出日志：</strong>
                  <ul>
                    <li v-for="(rlog, idx) in snowdropResults[0].runtimeLogs" :key="`rl-${idx}`">
                      {{ rlog }}
                    </li>
                  </ul>
                </div>
              </div>
              <div class="snowdrop-code">
                <strong>转换结果预览：</strong>
                <n-code
                  :code="snowdropResults[0].transformedCodePreview"
                  language="javascript"
                  word-wrap
                />
              </div>
              <div v-if="snowdropResults[0].originalCodePreview" class="snowdrop-code">
                <strong>原始代码预览：</strong>
                <n-code
                  :code="snowdropResults[0].originalCodePreview"
                  language="javascript"
                  word-wrap
                />
              </div>
            </template>
          </n-card>
        </div>
      </n-dialog-provider>
    </n-message-provider>
  </n-config-provider>
</template>

<style scoped>
.snowdrop-test-panel {
  position: fixed;
  right: 16px;
  bottom: 96px;
  z-index: 1000;
  max-width: 520px;
  display: none;
}

.snowdrop-test-header {
  display: flex;
  align-items: center;
  gap: 12px;
  margin-bottom: 8px;
}

.snowdrop-meta,
.snowdrop-stats,
.snowdrop-logs,
.snowdrop-code,
.snowdrop-sources {
  margin-top: 8px;
  font-size: 12px;
}

.snowdrop-test-error {
  margin-top: 8px;
  color: #f56c6c;
  font-size: 12px;
}

.snowdrop-test-loading {
  margin-top: 8px;
}

</style>
