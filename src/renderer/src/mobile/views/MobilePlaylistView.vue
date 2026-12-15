<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import { useRouter } from 'vue-router'
import { NEmpty, NSpin, useMessage } from 'naive-ui'
import { Capacitor } from '@capacitor/core'
import { Clipboard } from '@capacitor/clipboard'
import { usePlaylistStore } from '../../stores/playlistStore'
import {
  checkQrStatus,
  completeQrLogin,
  fetchQrImage,
  fetchQrKey,
  fetchUserPlaylists,
  getAccounts,
  getActiveAccount,
  migrateLegacyAccount,
  refreshActiveAccount,
  removeAccount,
  switchAccount,
  type NeteaseAccount
} from '../../apis/netease'
import { fetchPlaylistTracks } from '../../apis/netease/playlist/detail'
import type { WyPlaylistSummary, WySong } from '../../apis/netease/service'
import { mapNeteaseTrack } from '../helpers'
import MobileCover from '../components/MobileCover.vue'
import MarqueeText from '../components/MarqueeText.vue'
import MobileCoverFlow, { type CoverFlowItem } from '../components/MobileCoverFlow.vue'
import LayoutModeToggle from '../components/LayoutModeToggle.vue'
import { useLibraryLayout } from '../composables/useLibraryLayout'
import AppSheet from '../../ui/dialog/AppSheet.vue'
import { appDialog } from '../../ui/dialog/service'
import AppIcon from '../../ui/AppIcon.vue'

/**
 * 「我的」页（1.6.0 重做）
 * - 网易云：多账号、扫码登录、账号切换、Cookie 查看、歌单一键导入本地
 * - 自建歌单：新建 / 删除 / 打开；横屏保留 Cover Flow
 * - 所有确认类操作统一走 AppDialog，不再使用 naive-ui Dialog
 */
const router = useRouter()
const playlistStore = usePlaylistStore()
const message = useMessage()

const accounts = ref<NeteaseAccount[]>([])
const activeAccount = ref<NeteaseAccount | null>(null)
const playlistsLoading = ref(false)
const neteasePlaylists = ref<WyPlaylistSummary[]>([])
const importingId = ref<number | null>(null)

// ==================== 扫码登录 ====================
type QrState = 'loading' | 'waiting' | 'scanned' | 'success' | 'error'
const loginSheet = ref(false)
const qrImg = ref('')
const qrState = ref<QrState>('loading')
const qrText = ref('正在获取二维码…')
const qrError = ref('')
let pollTimer: ReturnType<typeof setInterval> | null = null
let pollBusy = false
let qrKey = ''

const accountsSheet = ref(false)

function stopPolling(): void {
  if (pollTimer !== null) {
    clearInterval(pollTimer)
    pollTimer = null
  }
  pollBusy = false
}

async function startQr(): Promise<void> {
  stopPolling()
  qrImg.value = ''
  qrError.value = ''
  qrState.value = 'loading'
  qrText.value = '正在获取二维码…'
  try {
    qrKey = await fetchQrKey()
    qrImg.value = await fetchQrImage(qrKey)
    qrState.value = 'waiting'
    qrText.value = '打开网易云音乐 App，扫一扫确认登录'
    pollTimer = setInterval(() => void pollQr(), 2000)
  } catch (e) {
    qrState.value = 'error'
    qrError.value = e instanceof Error ? e.message : '获取二维码失败'
    qrText.value = '二维码获取失败，请重试'
  }
}

async function pollQr(): Promise<void> {
  if (pollBusy || !qrKey) return
  pollBusy = true
  try {
    const st = await checkQrStatus(qrKey)
    switch (st.code) {
      case 800:
        qrText.value = '二维码已过期，正在刷新…'
        await startQr()
        break
      case 801:
        qrState.value = 'waiting'
        qrText.value = '等待扫码'
        break
      case 802:
        qrState.value = 'scanned'
        qrText.value = '已扫码，请在手机上确认登录'
        break
      case 803: {
        stopPolling()
        qrState.value = 'success'
        qrText.value = '登录成功，正在同步资料…'
        if (!st.cookie) {
          qrState.value = 'error'
          qrError.value = '登录凭据为空，请重新扫码'
          break
        }
        try {
          const account = await completeQrLogin(st.cookie, {
            nickname: st.nickname,
            avatarUrl: st.avatarUrl
          })
          activeAccount.value = account
          await reloadAccounts()
          await loadNeteasePlaylists()
          qrText.value = `欢迎回来，${account.nickname}`
          message.success(`已登录：${account.nickname}`)
          window.setTimeout(() => {
            loginSheet.value = false
          }, 700)
        } catch (e) {
          qrState.value = 'error'
          qrError.value = e instanceof Error ? e.message : '登录状态校验失败'
          qrText.value = '登录失败，请重试'
        }
        break
      }
      case 800:
        break
      default:
        break
    }
  } catch {
    // 网关抖动：保持当前状态，下一轮继续
  } finally {
    pollBusy = false
  }
}

async function openLogin(): Promise<void> {
  loginSheet.value = true
  await startQr()
}

function onLoginSheetChange(show: boolean): void {
  loginSheet.value = show
  if (!show) stopPolling()
}

// ==================== 账号 ====================

async function reloadAccounts(): Promise<void> {
  accounts.value = getAccounts()
  activeAccount.value = getActiveAccount()
}

async function loadNeteasePlaylists(): Promise<void> {
  const uid = activeAccount.value?.userId
  if (!uid) {
    neteasePlaylists.value = []
    return
  }
  playlistsLoading.value = true
  try {
    const list = await fetchUserPlaylists(uid)
    neteasePlaylists.value = list.filter((p) => p.id !== 0).slice(0, 12)
  } finally {
    playlistsLoading.value = false
  }
}

async function onSwitchAccount(account: NeteaseAccount): Promise<void> {
  if (account.userId === activeAccount.value?.userId) {
    accountsSheet.value = false
    return
  }
  const ok = switchAccount(account.userId)
  if (!ok) {
    message.error('切换失败，账号不存在')
    return
  }
  await reloadAccounts()
  await loadNeteasePlaylists()
  accountsSheet.value = false
  message.success(`已切换到 ${account.nickname}`)
}

async function onAddAccount(): Promise<void> {
  accountsSheet.value = false
  window.setTimeout(() => void openLogin(), 220)
}

async function onLogout(): Promise<void> {
  const account = activeAccount.value
  if (!account) return
  const ok = await appDialog.confirm(
    `退出后，${account.nickname} 的登录状态会从本机移除（可随时重新扫码）。`,
    { title: '退出网易云账号', confirmText: '退出', danger: true }
  )
  if (!ok) return
  await removeAccount(account.userId)
  await reloadAccounts()
  neteasePlaylists.value = []
  accountsSheet.value = false
  message.success('已退出登录')
}

async function copyText(text: string): Promise<void> {
  // Android WebView 里 navigator.clipboard 经常被权限策略拦住，
  // 原生端优先走 Capacitor Clipboard，Web 端再逐级降级。
  if (Capacitor.isNativePlatform()) {
    try {
      await Clipboard.write({ string: text })
      return
    } catch {
      // 插件不可用时继续尝试 Web API / execCommand
    }
  }
  if (navigator.clipboard?.writeText) {
    try {
      await navigator.clipboard.writeText(text)
      return
    } catch {
      // 继续降级
    }
  }
  const textarea = document.createElement('textarea')
  textarea.value = text
  textarea.setAttribute('readonly', '')
  textarea.style.position = 'fixed'
  textarea.style.top = '-1000px'
  textarea.style.opacity = '0'
  document.body.appendChild(textarea)
  textarea.select()
  textarea.setSelectionRange(0, textarea.value.length)
  const ok = document.execCommand('copy')
  textarea.remove()
  if (!ok) throw new Error('copy failed')
}

async function showCookie(): Promise<void> {
  const cookie = activeAccount.value?.cookie || ''
  if (!cookie) {
    message.warning('未找到登录凭据')
    return
  }
  const action = await appDialog.actions({
    title: '账号凭据',
    message: 'Cookie 仅保存在本机，用于访问网易云接口。请不要分享给他人。',
    actions: [
      { key: 'copy', label: '复制 Cookie', icon: 'copy' },
      { key: 'close', label: '关闭', icon: 'close' }
    ]
  })
  if (action === 'copy') {
    try {
      await copyText(cookie)
      message.success('Cookie 已复制')
    } catch {
      message.error('复制失败，请重试')
    }
  }
}

function onUserCardClick(): void {
  if (activeAccount.value) {
    accountsSheet.value = true
  } else {
    void openLogin()
  }
}

// ==================== 网易云歌单导入 ====================

async function importNeteasePlaylist(item: WyPlaylistSummary): Promise<void> {
  if (importingId.value) return
  importingId.value = item.id
  try {
    const tracks = await fetchPlaylistTracks<WySong>(item.id, 500)
    if (!tracks.length) {
      message.warning('这个歌单没有可导入的歌曲')
      return
    }
    const mapped = tracks.map((t) => mapNeteaseTrack(t))
    const name = `网易云 · ${item.name}`
    const created = playlistStore.createPlaylistFromTracks(name, mapped, item.cover)
    message.success(`已导入 ${mapped.length} 首到「${created.name}」`)
    router.push(`/playlist/${created.id}`)
  } catch (e) {
    message.error(e instanceof Error ? e.message : '导入失败')
  } finally {
    importingId.value = null
  }
}

// ==================== 自建歌单 ====================

async function create(): Promise<void> {
  const name = await appDialog.prompt('给新歌单起个名字', {
    title: '新建歌单',
    placeholder: '例如：通勤路上',
    confirmText: '创建'
  })
  if (!name || !name.trim()) return
  try {
    const pl = playlistStore.createPlaylistFromTracks(name.trim(), [])
    message.success('歌单已创建')
    router.push(`/playlist/${pl.id}`)
  } catch (e) {
    message.error(e instanceof Error ? e.message : '创建失败')
  }
}

async function rename(id: string, name: string): Promise<void> {
  const current = playlistStore.playlists.find((item) => item.id === id)
  if (!current) return
  const next = await appDialog.prompt('输入新的歌单名称', {
    title: '重命名歌单',
    defaultValue: name,
    placeholder: '歌单名称',
    confirmText: '保存'
  })
  if (next === null) return
  const trimmed = next.trim()
  if (!trimmed) {
    message.warning('歌单名称不能为空')
    return
  }
  if (trimmed === name) return
  try {
    playlistStore.updatePlaylist({ ...current, name: trimmed })
    message.success('歌单已重命名')
  } catch (e) {
    message.error(e instanceof Error ? e.message : '重命名失败')
  }
}

async function remove(id: string, name: string): Promise<void> {
  const ok = await appDialog.confirm(`删除后无法恢复，歌单「${name}」中的歌曲不会从本地文件删除。`, {
    title: '删除歌单',
    confirmText: '删除',
    danger: true
  })
  if (!ok) return
  playlistStore.removePlaylist(id)
  message.success('已删除')
}

const coverOf = (pl: { cover?: string; tracks: { cover?: string }[] }): string => {
  return pl.cover || pl.tracks[0]?.cover || ''
}

// ==================== 横屏 Cover Flow ====================
const { useCoverFlowNow } = useLibraryLayout()

const flowItems = computed<CoverFlowItem[]>(() =>
  playlistStore.playlists.map((pl) => ({
    id: pl.id,
    title: pl.name,
    subtitle: `${pl.tracks.length} 首 · 我的歌单`,
    cover: coverOf(pl),
    badge: `${pl.tracks.length} TRACKS`
  }))
)

const flowActive = computed(() => useCoverFlowNow.value && flowItems.value.length > 0)

const onFlowSelect = (item: CoverFlowItem): void => {
  router.push(`/playlist/${item.id}`)
}

// ==================== 生命周期 ====================

async function bootstrap(): Promise<void> {
  playlistStore.loadFromStorage()
  await migrateLegacyAccount()
  await reloadAccounts()
  if (activeAccount.value) {
    const refreshed = await refreshActiveAccount()
    if (refreshed) activeAccount.value = refreshed
    await reloadAccounts()
    await loadNeteasePlaylists()
  }
}

function onAccountChanged(): void {
  void reloadAccounts()
  void loadNeteasePlaylists()
}

onMounted(() => {
  void bootstrap()
  window.addEventListener('netease:account-changed', onAccountChanged)
})

onBeforeUnmount(() => {
  stopPolling()
  window.removeEventListener('netease:account-changed', onAccountChanged)
})
</script>

<template>
  <div class="mp-page" :class="{ 'cf-mode': flowActive }">
    <div class="mp-header mp-rise">
      <div>
        <div class="mp-title">我的</div>
        <div class="mp-sub">网易云账号 · 收藏与自建歌单</div>
      </div>
      <div class="header-side">
        <LayoutModeToggle />
        <button class="mp-btn-icon" aria-label="网易云登录" @click="activeAccount ? (accountsSheet = true) : openLogin()">
          <AppIcon name="qrcode" :size="20" />
        </button>
        <button class="mp-btn-icon" aria-label="设置" @click="router.push('/settings')">
          <AppIcon name="settings" :size="20" />
        </button>
      </div>
    </div>

    <MobileCoverFlow
      v-if="flowActive"
      :items="flowItems"
      label="我的歌单"
      eyebrow="MY PLAYLISTS"
      @select="onFlowSelect"
    />

    <div v-else class="mp-scroll">
      <!-- 用户卡片 -->
      <div
        class="user-card mp-rise mp-press"
        :class="{ 'is-login': !!activeAccount }"
        style="--mp-rise-delay: 0.05s"
        @click="onUserCardClick"
      >
        <div class="user-avatar">
          <img v-if="activeAccount?.avatarUrl" :src="activeAccount.avatarUrl" alt="" />
          <AppIcon v-else name="user" :size="25" />
        </div>
        <div class="user-main">
          <div class="user-name">
            <MarqueeText
              class="user-name-text"
              :text="activeAccount ? activeAccount.nickname : '未登录网易云'"
            />
            <span v-if="activeAccount && activeAccount.vipType > 0" class="vip-badge">
              <AppIcon name="crown" :size="11" />VIP
            </span>
            <span v-if="activeAccount && activeAccount.level > 0" class="level-badge">Lv.{{ activeAccount.level }}</span>
          </div>
          <div class="user-sub">
            <template v-if="activeAccount">
              已连接 · {{ accounts.length > 1 ? `${accounts.length} 个账号` : '点击管理账号' }}
            </template>
            <template v-else>扫码登录后同步歌单、每日推荐与播放地址</template>
          </div>
        </div>
        <span class="user-action">
          {{ activeAccount ? '管理' : '扫码登录' }}
          <AppIcon name="chevron-right" :size="14" />
        </span>
      </div>

      <!-- 网易云歌单 -->
      <template v-if="activeAccount">
        <div class="mp-section mp-rise" style="--mp-rise-delay: 0.08s">
          <span class="mp-section-title">网易云歌单</span>
          <span class="mp-section-more" @click="loadNeteasePlaylists">
            <AppIcon :name="playlistsLoading ? 'loader' : 'refresh'" :size="14" />
            刷新
          </span>
        </div>

        <div v-if="playlistsLoading" class="inline-loading"><n-spin size="small" /></div>
        <div v-else-if="neteasePlaylists.length" class="netease-list mp-rise" style="--mp-rise-delay: 0.1s">
          <div v-for="item in neteasePlaylists" :key="item.id" class="wy-row">
            <div class="wy-cover" @click="router.push(`/online-playlist/${item.id}`)">
              <MobileCover :src="item.cover" :size="96" radius="0" />
            </div>
            <div class="wy-main" @click="router.push(`/online-playlist/${item.id}`)">
              <div class="wy-name">{{ item.name }}</div>
              <div class="wy-sub">{{ item.trackCount }} 首</div>
            </div>
            <button
              type="button"
              class="wy-import"
              :disabled="importingId === item.id"
              @click="importNeteasePlaylist(item)"
            >
              <AppIcon :name="importingId === item.id ? 'loader' : 'download'" :size="15" :spin="importingId === item.id" />
              导入
            </button>
          </div>
        </div>
        <div v-else class="wy-empty mp-rise">
          <AppIcon name="cloud" :size="22" />
          <span>暂无歌单，或接口暂时不可用</span>
        </div>
      </template>

      <!-- 我的歌单 -->
      <div class="mp-section mp-rise" style="--mp-rise-delay: 0.14s">
        <span class="mp-section-title">我的歌单</span>
        <span class="mp-section-more" @click="create">
          <AppIcon name="plus" :size="15" /> 新建
        </span>
      </div>

      <div v-if="playlistStore.playlists.length" class="mp-list mp-rise" style="--mp-rise-delay: 0.16s">
        <div
          v-for="pl in playlistStore.playlists"
          :key="pl.id"
          class="pl-row"
          @click="router.push(`/playlist/${pl.id}`)"
        >
          <div class="pl-cover-wrap" :class="{ favorite: pl.id === 'favorite' }">
            <AppIcon v-if="pl.id === 'favorite'" name="heart" :size="25" class="fav-icon" />
            <MobileCover v-else :src="coverOf(pl)" :size="96" radius="0" />
          </div>
          <div class="pl-main">
            <div class="pl-name">{{ pl.name }}</div>
            <div class="pl-sub">{{ pl.tracks.length }} 首</div>
          </div>
          <button
            v-if="pl.id !== 'favorite'"
            type="button"
            class="pl-edit"
            aria-label="重命名歌单"
            @click.stop="rename(pl.id, pl.name)"
          >
            <AppIcon name="edit" :size="17" />
          </button>
          <button
            v-if="pl.id !== 'favorite'"
            type="button"
            class="pl-del"
            aria-label="删除歌单"
            @click.stop="remove(pl.id, pl.name)"
          >
            <AppIcon name="trash" :size="18" />
          </button>
          <AppIcon v-else name="chevron-right" :size="17" class="pl-arrow" />
        </div>
      </div>

      <n-empty
        v-if="!playlistStore.playlists.length"
        description="还没有歌单，点击上方新建"
        style="padding: 60px 0"
      />
      <div class="mp-bottom-space"></div>
    </div>

    <!-- 扫码登录 -->
    <AppSheet
      :show="loginSheet"
      title="网易云扫码登录"
      subtitle="登录后可播放会员曲目、同步歌单与每日推荐"
      max-height="92dvh"
      @update:show="onLoginSheetChange"
    >
      <div class="login-sheet">
        <div class="qr-frame" :class="qrState">
          <img v-if="qrImg" :src="qrImg" class="qr-img" alt="登录二维码" />
          <n-spin v-else size="medium" />
          <div v-if="qrState === 'scanned'" class="qr-overlay">
            <span class="qr-overlay-icon"><AppIcon name="check" :size="34" :stroke="2.4" /></span>
            <span>已扫码，请在手机确认</span>
          </div>
          <div v-if="qrState === 'success'" class="qr-overlay success">
            <span class="qr-overlay-icon"><AppIcon name="check" :size="34" :stroke="2.4" /></span>
            <span>登录成功</span>
          </div>
          <button v-if="qrState === 'error'" type="button" class="qr-retry" @click="startQr">
            <AppIcon name="refresh" :size="18" />
            重新获取
          </button>
        </div>

        <div class="login-status" :class="qrState">{{ qrText }}</div>
        <div v-if="qrError" class="login-error">{{ qrError }}</div>

        <ol class="login-steps">
          <li>打开手机上的「网易云音乐」App</li>
          <li>点右上角「扫一扫」，扫描上方二维码</li>
          <li>在手机上确认登录，本页会自动完成</li>
        </ol>

        <button type="button" class="login-refresh" @click="startQr">
          <AppIcon name="refresh" :size="16" />
          刷新二维码
        </button>
      </div>
    </AppSheet>

    <!-- 账号管理 -->
    <AppSheet v-model:show="accountsSheet" title="网易云账号" subtitle="扫码登录的账号都保存在本机">
      <div class="account-sheet">
        <button
          v-for="account in accounts"
          :key="account.userId"
          type="button"
          class="account-row"
          :class="{ active: account.userId === activeAccount?.userId }"
          @click="onSwitchAccount(account)"
        >
          <span class="account-avatar">
            <img v-if="account.avatarUrl" :src="account.avatarUrl" alt="" />
            <AppIcon v-else name="user" :size="20" />
          </span>
          <span class="account-main">
            <span class="account-name">
              {{ account.nickname }}
              <span v-if="account.vipType > 0" class="vip-badge"><AppIcon name="crown" :size="10" />VIP</span>
            </span>
            <span class="account-sub">Lv.{{ account.level || 1 }} · UID {{ account.userId }}</span>
          </span>
          <span v-if="account.userId === activeAccount?.userId" class="account-check">
            <AppIcon name="check" :size="17" :stroke="2.4" />
          </span>
          <span v-else class="account-switch">切换</span>
        </button>

        <div class="account-actions">
          <button type="button" class="acc-action" @click="onAddAccount">
            <AppIcon name="plus" :size="18" />
            添加账号
          </button>
          <button type="button" class="acc-action" @click="showCookie">
            <AppIcon name="copy" :size="18" />
            查看凭据
          </button>
          <button type="button" class="acc-action danger" @click="onLogout">
            <AppIcon name="logout" :size="18" />
            退出当前账号
          </button>
        </div>
      </div>
    </AppSheet>
  </div>
</template>

<style scoped>
/* ==================== 用户卡片 ==================== */
.user-card {
  display: flex;
  align-items: center;
  gap: 12px;
  margin: 8px 16px 4px;
  padding: 16px;
  background: var(--mp-bg-elevated);
  border-radius: var(--mp-r-lg, 28px);
  box-shadow: var(--mp-shadow-sm);
  transition: transform 0.15s cubic-bezier(0.32, 0.72, 0.35, 1);
}

.user-card.is-login {
  background:
    radial-gradient(100% 160% at 100% 0%, color-mix(in srgb, var(--mp-primary) 14%, transparent) 0%, transparent 60%),
    var(--mp-bg-elevated);
}

.user-avatar {
  width: 54px;
  height: 54px;
  border-radius: 50%;
  overflow: hidden;
  background: var(--mp-fill-strong);
  color: var(--mp-text-2);
  display: flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
}

.user-avatar img {
  width: 100%;
  height: 100%;
  object-fit: cover;
}

.user-main {
  flex: 1;
  min-width: 0;
}

.user-name {
  display: flex;
  align-items: center;
  gap: 4px;
  min-width: 0;
  max-width: 100%;
  overflow: hidden;
  font-size: 16px;
  font-weight: 700;
  color: var(--mp-text);
}

/* 昵称单独占一个可收缩区域：超长时跑马灯滚动，等级/VIP 徽章固定可见 */
.user-name-text {
  flex: 0 1 auto;
  min-width: 0;
  max-width: 100%;
  line-height: 1.2;
}

.user-name-text :deep(.mq-text) {
  padding-right: 10px;
}

/* 滚动时两侧轻微淡出，避免文字被硬切 */
.user-name-text.mq.is-scrolling {
  -webkit-mask-image: linear-gradient(90deg, transparent 0, #000 7px, #000 calc(100% - 9px), transparent 100%);
  mask-image: linear-gradient(90deg, transparent 0, #000 7px, #000 calc(100% - 9px), transparent 100%);
}

.vip-badge {
  display: inline-flex;
  align-items: center;
  gap: 2px;
  height: 17px;
  padding: 0 6px;
  border-radius: 6px;
  background: linear-gradient(135deg, #f5c451, #e8a020);
  color: #4a2c00;
  font-size: 9px;
  font-weight: 800;
  flex-shrink: 0;
}

.level-badge {
  height: 17px;
  padding: 0 6px;
  border-radius: 6px;
  background: var(--mp-fill);
  color: var(--mp-text-2);
  font-size: 9px;
  font-weight: 650;
  display: inline-flex;
  align-items: center;
  flex-shrink: 0;
}

.user-sub {
  font-size: 12px;
  color: var(--mp-text-2);
  margin-top: 4px;
}

.user-action {
  flex-shrink: 0;
  display: inline-flex;
  align-items: center;
  gap: 1px;
  padding: 7px 12px 7px 14px;
  border-radius: var(--mp-r-pill);
  background: var(--mp-primary);
  color: #fff;
  font-size: 12.5px;
  font-weight: 600;
}

/* ==================== 网易云歌单 ==================== */
.inline-loading {
  display: flex;
  justify-content: center;
  padding: 20px;
}

.netease-list {
  margin: 0 16px;
  background: var(--mp-bg-elevated);
  border-radius: var(--mp-r-lg);
  box-shadow: var(--mp-shadow-sm);
  overflow: hidden;
}

.wy-row {
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 9px 12px;
  border-bottom: 0.5px solid var(--mp-separator);
}

.wy-row:last-child {
  border-bottom: 0;
}

.wy-cover {
  width: 48px;
  height: 48px;
  border-radius: 14px;
  overflow: hidden;
  flex-shrink: 0;
  background: var(--mp-bg-secondary);
}

.wy-main {
  flex: 1;
  min-width: 0;
}

.wy-name {
  font-size: 13.5px;
  font-weight: 600;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.wy-sub {
  margin-top: 2px;
  font-size: 11px;
  color: var(--mp-text-3);
}

.wy-import {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  height: 32px;
  padding: 0 12px;
  border: 0;
  border-radius: 11px;
  background: var(--mp-primary-soft);
  color: var(--mp-primary);
  font-size: 11.5px;
  font-weight: 650;
  flex-shrink: 0;
}

.wy-import:disabled {
  opacity: 0.6;
}

.wy-empty {
  display: flex;
  align-items: center;
  gap: 8px;
  margin: 0 16px;
  padding: 16px;
  border-radius: var(--mp-r-lg);
  background: var(--mp-bg-elevated);
  color: var(--mp-text-3);
  font-size: 12px;
}

/* ==================== 我的歌单 ==================== */
.pl-row {
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 10px 16px;
  border-bottom: 0.5px solid var(--mp-separator);
  transition: background 0.15s ease;
}

.pl-row:last-child {
  border-bottom: none;
}

.pl-row:active {
  background: var(--mp-fill);
}

/* 横屏的通用列表会切成双列；歌单行必须横跨整行，否则只有左半边能点 */
@media (orientation: landscape) {
  .pl-row {
    grid-column: 1 / -1;
    width: 100%;
  }
}

.pl-cover-wrap {
  width: 58px;
  height: 58px;
  border-radius: var(--mp-r-md);
  overflow: hidden;
  background: var(--mp-bg-secondary);
  flex-shrink: 0;
  display: flex;
  align-items: center;
  justify-content: center;
  box-shadow: var(--mp-shadow-sm);
}

.pl-cover-wrap.favorite {
  background: linear-gradient(135deg, #ff7eb3, #ff375f);
}

.fav-icon {
  color: #fff;
}

.pl-main {
  flex: 1;
  min-width: 0;
}

.pl-name {
  font-size: 14px;
  font-weight: 600;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.pl-sub {
  margin-top: 3px;
  font-size: 11.5px;
  color: var(--mp-text-3);
}

.pl-edit,
.pl-del {
  width: 34px;
  height: 34px;
  border: 0;
  border-radius: 11px;
  background: transparent;
  color: var(--mp-text-3);
  display: flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
}

.pl-edit:active {
  background: var(--mp-fill);
  color: var(--mp-primary);
}

.pl-del:active {
  background: color-mix(in srgb, var(--mp-danger) 12%, transparent);
  color: var(--mp-danger);
}

.pl-arrow {
  color: var(--mp-text-3);
  flex-shrink: 0;
}

/* ==================== 登录弹层 ==================== */
.login-sheet {
  display: flex;
  flex-direction: column;
  align-items: center;
  padding: 4px 22px 18px;
}

.qr-frame {
  position: relative;
  width: min(240px, 64vw);
  aspect-ratio: 1;
  border-radius: 24px;
  background: #fff;
  border: 1px solid rgba(0, 0, 0, 0.06);
  display: flex;
  align-items: center;
  justify-content: center;
  overflow: hidden;
  box-shadow: 0 16px 36px -24px rgba(0, 0, 0, 0.4);
}

.qr-img {
  width: 88%;
  height: 88%;
  object-fit: contain;
}

.qr-overlay {
  position: absolute;
  inset: 0;
  background: rgba(12, 13, 16, 0.78);
  color: #fff;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 10px;
  font-size: 12.5px;
  font-weight: 600;
  text-align: center;
  padding: 16px;
}

.qr-overlay.success {
  background: rgba(16, 138, 88, 0.9);
}

.qr-overlay-icon {
  width: 54px;
  height: 54px;
  border-radius: 50%;
  background: rgba(255, 255, 255, 0.16);
  display: flex;
  align-items: center;
  justify-content: center;
}

.qr-retry {
  position: absolute;
  inset: 0;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 8px;
  border: 0;
  background: var(--mp-bg-secondary);
  color: var(--mp-text-2);
  font-size: 13px;
}

.login-status {
  margin-top: 16px;
  font-size: 13px;
  font-weight: 600;
  color: var(--mp-text-2);
  text-align: center;
}

.login-status.success {
  color: #10b981;
}

.login-status.error {
  color: var(--mp-danger);
}

.login-error {
  margin-top: 6px;
  font-size: 11.5px;
  color: var(--mp-danger);
  text-align: center;
}

.login-steps {
  margin: 16px 0 0;
  padding: 0 0 0 18px;
  width: 100%;
  color: var(--mp-text-3);
  font-size: 11.5px;
  line-height: 1.9;
}

.login-steps li::marker {
  color: var(--mp-primary);
  font-weight: 700;
}

.login-refresh {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  margin-top: 14px;
  border: 0;
  background: transparent;
  color: var(--mp-primary);
  font-size: 12px;
  font-weight: 600;
}

/* ==================== 账号管理 ==================== */
.account-sheet {
  padding: 2px 20px 16px;
}

.account-row {
  display: flex;
  align-items: center;
  gap: 12px;
  width: 100%;
  padding: 12px;
  border: 1.5px solid transparent;
  border-radius: 18px;
  background: var(--mp-bg-secondary);
  margin-bottom: 8px;
  color: var(--mp-text);
  text-align: left;
}

.account-row.active {
  border-color: var(--mp-primary);
  background: color-mix(in srgb, var(--mp-primary) 7%, var(--mp-bg-elevated));
}

.account-avatar {
  width: 44px;
  height: 44px;
  border-radius: 50%;
  overflow: hidden;
  background: var(--mp-fill-strong);
  display: flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
}

.account-avatar img {
  width: 100%;
  height: 100%;
  object-fit: cover;
}

.account-main {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 3px;
}

.account-name {
  display: flex;
  align-items: center;
  gap: 5px;
  font-size: 14px;
  font-weight: 650;
}

.account-sub {
  font-size: 10.5px;
  color: var(--mp-text-3);
}

.account-check {
  width: 26px;
  height: 26px;
  border-radius: 50%;
  background: var(--mp-primary);
  color: #fff;
  display: flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
}

.account-switch {
  font-size: 11.5px;
  font-weight: 600;
  color: var(--mp-primary);
  flex-shrink: 0;
}

.account-actions {
  display: flex;
  flex-direction: column;
  gap: 6px;
  margin-top: 12px;
}

.acc-action {
  display: flex;
  align-items: center;
  gap: 10px;
  height: 48px;
  padding: 0 14px;
  border: 0;
  border-radius: 15px;
  background: var(--mp-fill);
  color: var(--mp-text);
  font-size: 13px;
  font-weight: 550;
  text-align: left;
}

.acc-action.danger {
  color: var(--mp-danger);
}
</style>
