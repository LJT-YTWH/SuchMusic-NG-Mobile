import { createRouter, createWebHashHistory } from 'vue-router'
import { isNativeMobile } from '../platform'

// 全部路由组件按需加载：移动端首屏不再打包桌面端页面与其重型依赖（歌词引擎、任务栏歌词等），
// 首包体积和冷启动时间显著下降。
const HomeView = () => import('../views/HomeView.vue')
const LocalMusicView = () => import('../views/LocalMusicView.vue')
const PlaylistView = () => import('../views/PlaylistView.vue')
const PlaylistDetailView = () => import('../views/PlaylistDetailView.vue')
const RecentPlayView = () => import('../views/RecentPlayView.vue')
const PlaylistSquareView = () => import('../views/PlaylistSquareView.vue')
const ToplistView = () => import('../views/ToplistView.vue')
const SearchView = () => import('../views/SearchView.vue')
const DesktopLyricView = () => import('../views/DesktopLyricView.vue')
const TaskbarLyricView = () => import('../views/TaskbarLyricView.vue')
const MainLayout = () => import('../layout/MainLayout.vue')
const MobileLayout = () => import('../layout/MobileLayout.vue')

// 移动端视图
const MobileHomeView = () => import('../mobile/views/MobileHomeView.vue')
const MobileLocalMusicView = () => import('../mobile/views/MobileLocalMusicView.vue')
const MobilePlaylistView = () => import('../mobile/views/MobilePlaylistView.vue')
const MobilePlaylistDetailView = () => import('../mobile/views/MobilePlaylistDetailView.vue')
const MobileRecentView = () => import('../mobile/views/MobileRecentView.vue')
const MobileSquareView = () => import('../mobile/views/MobileSquareView.vue')
const MobileToplistView = () => import('../mobile/views/MobileToplistView.vue')
const MobileSearchView = () => import('../mobile/views/MobileSearchView.vue')
const MobileOnlinePlaylistView = () => import('../mobile/views/MobileOnlinePlaylistView.vue')

// 1.6.0 新增页面按需加载，避免拖慢首屏
const MobileDailyView = () => import('../mobile/views/MobileDailyView.vue')
const MobileArtistView = () => import('../mobile/views/MobileArtistView.vue')
const MobileAlbumView = () => import('../mobile/views/MobileAlbumView.vue')
const MobileStatsView = () => import('../mobile/views/MobileStatsView.vue')

const router = createRouter({
  history: createWebHashHistory(),
  routes: [
    {
      path: '/',
      component: isNativeMobile ? MobileLayout : MainLayout,
      children: [
        {
          path: '',
          name: 'home',
          component: isNativeMobile ? MobileHomeView : HomeView
        },
        {
          path: 'local',
          name: 'local',
          component: isNativeMobile ? MobileLocalMusicView : LocalMusicView
        },
        {
          path: 'playlist',
          name: 'playlist',
          component: isNativeMobile ? MobilePlaylistView : PlaylistView
        },
        {
          path: 'playlist/:id',
          name: 'playlist-detail',
          component: isNativeMobile ? MobilePlaylistDetailView : PlaylistDetailView
        },
        {
          path: 'recent',
          name: 'recent',
          component: isNativeMobile ? MobileRecentView : RecentPlayView
        },
        {
          path: 'playlist-square',
          name: 'playlist-square',
          component: isNativeMobile ? MobileSquareView : PlaylistSquareView
        },
        {
          path: 'toplist',
          name: 'toplist',
          component: isNativeMobile ? MobileToplistView : ToplistView
        },
        {
          path: 'search',
          name: 'search',
          component: isNativeMobile ? MobileSearchView : SearchView
        },
        {
          // 在线歌单详情（移动端新增）
          path: 'online-playlist/:id',
          name: 'online-playlist',
          component: MobileOnlinePlaylistView
        },
        {
          path: 'daily',
          name: 'daily',
          component: MobileDailyView
        },
        {
          path: 'artist/:id',
          name: 'artist',
          component: MobileArtistView
        },
        {
          path: 'album/:id',
          name: 'album',
          component: MobileAlbumView
        },
        {
          path: 'stats',
          name: 'stats',
          component: MobileStatsView
        },
        {
          // 设置（移动端）
          path: 'settings',
          name: 'settings',
          component: () => import('../mobile/views/settings/MobileSettingsHome.vue')
        },
        {
          path: 'settings/:section',
          name: 'settings-section',
          component: () => import('../mobile/views/settings/MobileSettingsSection.vue')
        }
      ]
    },
    {
      path: '/desktop-lyric',
      name: 'desktop-lyric',
      component: DesktopLyricView
    },
    {
      path: '/taskbar-lyric',
      name: 'taskbar-lyric',
      component: TaskbarLyricView
    }
  ]
})

export default router
