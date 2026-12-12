/**
 * 1.6.0 自绘 SVG 图标库（24×24，描边风格）
 *
 * 新 UI 一律使用这里的图标，不依赖图标字体、不使用 emoji：
 * - 线条统一 24 网格、round cap / join，视觉重量一致
 * - 需要实心的地方在片段内显式写 fill="currentColor" stroke="none"
 * - AppIcon.vue 以 v-html 渲染内部片段，内容全部是常量，无注入风险
 */
export type IconName =
  | 'home'
  | 'search'
  | 'compass'
  | 'folder'
  | 'folder-open'
  | 'music'
  | 'play'
  | 'pause'
  | 'next'
  | 'prev'
  | 'stop'
  | 'settings'
  | 'qrcode'
  | 'user'
  | 'users'
  | 'heart'
  | 'clock'
  | 'history'
  | 'list'
  | 'queue'
  | 'more'
  | 'close'
  | 'chevron-right'
  | 'chevron-left'
  | 'chevron-up'
  | 'chevron-down'
  | 'arrow-up'
  | 'arrow-down'
  | 'arrow-left'
  | 'arrow-right'
  | 'check'
  | 'plus'
  | 'minus'
  | 'trash'
  | 'refresh'
  | 'shuffle'
  | 'repeat'
  | 'repeat-one'
  | 'volume'
  | 'volume-mute'
  | 'moon'
  | 'sun'
  | 'palette'
  | 'sliders'
  | 'equalizer'
  | 'info'
  | 'tv'
  | 'phone'
  | 'download'
  | 'share'
  | 'cloud'
  | 'star'
  | 'disc'
  | 'mic'
  | 'sparkles'
  | 'album'
  | 'artist'
  | 'stats'
  | 'logout'
  | 'switch'
  | 'copy'
  | 'eye'
  | 'eye-off'
  | 'edit'
  | 'radio'
  | 'wifi-off'
  | 'crown'
  | 'headphones'
  | 'lyrics'
  | 'grid'
  | 'image'
  | 'link'
  | 'keyboard'
  | 'power'
  | 'pin'
  | 'fire'
  | 'calendar'
  | 'play-circle'
  | 'pause-circle'
  | 'loader'
  | 'circle'
  | 'dot'
  | 'alert'
  | 'help'
  | 'external'
  | 'filter'
  | 'sort'
  | 'scan'
  | 'storage'
  | 'lock'
  | 'unlock'
  | 'drag'
  | 'wave'
  | 'timer'
  | 'headset'
  | 'tag'
  | 'code'

export const ICONS: Record<string, string> = {
  home:
    '<path d="M3.6 10.6 12 3.9l8.4 6.7V20a1 1 0 0 1-1 1h-4.9v-6.1H9.5V21H4.6a1 1 0 0 1-1-1v-9.4Z"/>',
  search:
    '<circle cx="11" cy="11" r="7"/><path d="m16.3 16.3 4.3 4.3"/>',
  compass:
    '<circle cx="12" cy="12" r="9"/><path d="m15.7 8.3-2.2 5.2-5.2 2.2 2.2-5.2 5.2-2.2Z"/>',
  folder:
    '<path d="M3.5 7.4a2 2 0 0 1 2-2h3.7l2 2h7.3a2 2 0 0 1 2 2v8.2a2 2 0 0 1-2 2h-13a2 2 0 0 1-2-2V7.4Z"/>',
  'folder-open':
    '<path d="M3.5 7.4a2 2 0 0 1 2-2h3.7l2 2h7.3a2 2 0 0 1 2 2v1.2H6.9a2 2 0 0 0-1.9 1.4L3.5 17.6V7.4Z"/><path d="M5 11.8h15.5l-2.2 7.3a2 2 0 0 1-1.9 1.4H4.6a2 2 0 0 1-1.9-2.6l2.3-6.1Z"/>',
  music:
    '<path d="M9 18.4V6.9c0-.5.35-.94.84-1.05l8.8-1.96A1 1 0 0 1 20 4.87v11.3"/><circle cx="6.7" cy="18.4" r="2.3"/><circle cx="17.7" cy="16.2" r="2.3"/>',
  play:
    '<path d="M8 5.4c0-.9 1-1.45 1.76-.98l9.2 6.05c.72.47.72 1.5 0 1.97l-9.2 6.05c-.76.47-1.76-.08-1.76-.98V5.4Z" fill="currentColor" stroke="none"/>',
  pause:
    '<rect x="6.6" y="4.8" width="3.6" height="14.4" rx="1.4" fill="currentColor" stroke="none"/><rect x="13.8" y="4.8" width="3.6" height="14.4" rx="1.4" fill="currentColor" stroke="none"/>',
  next:
    '<path d="M6 5.7c0-.8.9-1.3 1.56-.87l8.2 5.3c.63.4.63 1.34 0 1.74l-8.2 5.3C6.9 17.6 6 17.1 6 16.3V5.7Z" fill="currentColor" stroke="none"/><path d="M18.6 5v14"/>',
  prev:
    '<path d="M18 5.7c0-.8-.9-1.3-1.56-.87l-8.2 5.3c-.63.4-.63 1.34 0 1.74l8.2 5.3C17.1 17.6 18 17.1 18 16.3V5.7Z" fill="currentColor" stroke="none"/><path d="M5.4 5v14"/>',
  stop:
    '<rect x="6" y="6" width="12" height="12" rx="2.2" fill="currentColor" stroke="none"/>',
  settings:
    '<circle cx="12" cy="12" r="3.1"/><path d="M19.3 13.5a7.4 7.4 0 0 0 .05-3l1.7-1.3-2-3.4-2 .82a7.3 7.3 0 0 0-2.6-1.5L14.2 2h-4.1l-.3 2.1a7.3 7.3 0 0 0-2.6 1.5l-2-.82-2 3.4 1.7 1.3a7.4 7.4 0 0 0-.05 3l-1.7 1.3 2 3.4 2-.82a7.3 7.3 0 0 0 2.6 1.5l.3 2.1h4.1l.3-2.1a7.3 7.3 0 0 0 2.6-1.5l2 .82 2-3.4-1.65-1.3Z"/>',
  qrcode:
    '<rect x="3.5" y="3.5" width="6.4" height="6.4" rx="1.2"/><rect x="14.1" y="3.5" width="6.4" height="6.4" rx="1.2"/><rect x="3.5" y="14.1" width="6.4" height="6.4" rx="1.2"/><path d="M14.1 14.1h2.6v2.6h-2.6zM17.9 14.1h2.6M20.5 16.7v3.8M14.1 18.9h2.6M17.9 20.5h2.6v-1.6"/>',
  user:
    '<circle cx="12" cy="8.1" r="3.7"/><path d="M4.8 20.3c.6-3.4 3.6-5.5 7.2-5.5s6.6 2.1 7.2 5.5"/>',
  users:
    '<circle cx="9" cy="8.4" r="3.3"/><path d="M3 20c.5-3 3-4.9 6-4.9s5.5 1.9 6 4.9"/><path d="M15.4 5.5a3.2 3.2 0 0 1 0 6.2M17 15.6c2.1.4 3.6 2 4 4.4"/>',
  heart:
    '<path d="M12 20.4S4 15.5 4 9.9A4.35 4.35 0 0 1 12 7.1a4.35 4.35 0 0 1 8 2.8c0 5.6-8 10.5-8 10.5Z"/>',
  clock:
    '<circle cx="12" cy="12" r="8.8"/><path d="M12 7.2v5.2l3.4 2"/>',
  history:
    '<path d="M3.8 12a8.2 8.2 0 1 0 2.5-5.9"/><path d="M3.5 4.6v3.8h3.8"/><path d="M12 7.6v4.9l3.2 1.9"/>',
  list:
    '<path d="M8.5 6h12M8.5 12h12M8.5 18h12"/><circle cx="4.2" cy="6" r="1" fill="currentColor" stroke="none"/><circle cx="4.2" cy="12" r="1" fill="currentColor" stroke="none"/><circle cx="4.2" cy="18" r="1" fill="currentColor" stroke="none"/>',
  queue:
    '<path d="M4 6.2h9M4 11.2h9M4 16.2h6"/><path d="m16 8.4 4.5 2.8L16 14V8.4Z" fill="currentColor" stroke="none"/>',
  more:
    '<circle cx="5" cy="12" r="1.5" fill="currentColor" stroke="none"/><circle cx="12" cy="12" r="1.5" fill="currentColor" stroke="none"/><circle cx="19" cy="12" r="1.5" fill="currentColor" stroke="none"/>',
  close: '<path d="m6 6 12 12M18 6 6 18"/>',
  'chevron-right': '<path d="m9.2 5.4 6.6 6.6-6.6 6.6"/>',
  'chevron-left': '<path d="M14.8 5.4 8.2 12l6.6 6.6"/>',
  'chevron-up': '<path d="m5.4 15 6.6-6.6 6.6 6.6"/>',
  'chevron-down': '<path d="m5.4 9 6.6 6.6L18.6 9"/>',
  'arrow-up': '<path d="M12 20V5M5.8 11.2 12 5l6.2 6.2"/>',
  'arrow-down': '<path d="M12 4v15M5.8 12.8 12 19l6.2-6.2"/>',
  'arrow-left': '<path d="M20 12H5M11.2 5.8 5 12l6.2 6.2"/>',
  'arrow-right': '<path d="M4 12h15M12.8 5.8 19 12l-6.2 6.2"/>',
  check: '<path d="m4.8 12.6 4.6 4.6L19.4 7"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  minus: '<path d="M5 12h14"/>',
  trash:
    '<path d="M4.5 6.8h15M9.5 4h5M7 6.8l.9 13a1.4 1.4 0 0 0 1.4 1.2h5.4a1.4 1.4 0 0 0 1.4-1.2l.9-13"/><path d="M10.2 10.4v6.2M13.8 10.4v6.2"/>',
  refresh:
    '<path d="M20 12a8 8 0 1 1-2.4-5.7"/><path d="M20.2 3.8v4.4h-4.4"/>',
  shuffle:
    '<path d="M3.5 6.5h3.2c1.6 0 2.5.9 3.4 2.2l4 6.1c.9 1.3 1.8 2.2 3.4 2.2h3"/><path d="M17.2 13.5 20.5 17l-3.3 3.5M3.5 17.5h3.2c1.6 0 2.5-.9 3.4-2.2l1-1.5M13.7 9.2l.4-.5c.9-1.3 1.8-2.2 3.4-2.2h3"/><path d="M17.2 3.5 20.5 7l-3.3 3.5"/>',
  repeat:
    '<path d="M4 9.5A4.5 4.5 0 0 1 8.5 5H19"/><path d="m16 2 3 3-3 3"/><path d="M20 14.5a4.5 4.5 0 0 1-4.5 4.5H5"/><path d="m8 22-3-3 3-3"/>',
  'repeat-one':
    '<path d="M4 9.5A4.5 4.5 0 0 1 8.5 5H19"/><path d="m16 2 3 3-3 3"/><path d="M20 14.5a4.5 4.5 0 0 1-4.5 4.5H5"/><path d="m8 22-3-3 3-3"/><path d="M12 9.8v4.4M11 10.6l1-.8"/>',
  volume:
    '<path d="M4 9.4h3.2L12 5.2v13.6l-4.8-4.2H4V9.4Z"/><path d="M15.5 8.8a4.6 4.6 0 0 1 0 6.4M18.3 6.3a8.2 8.2 0 0 1 0 11.4"/>',
  'volume-mute':
    '<path d="M4 9.4h3.2L12 5.2v13.6l-4.8-4.2H4V9.4Z"/><path d="m16 9.5 5 5M21 9.5l-5 5"/>',
  moon: '<path d="M20.4 14.2A8.6 8.6 0 0 1 9.8 3.6a8.6 8.6 0 1 0 10.6 10.6Z"/>',
  sun:
    '<circle cx="12" cy="12" r="4.2"/><path d="M12 2.6v2.2M12 19.2v2.2M2.6 12h2.2M19.2 12h2.2M5.4 5.4l1.5 1.5M17.1 17.1l1.5 1.5M18.6 5.4l-1.5 1.5M6.9 17.1l-1.5 1.5"/>',
  palette:
    '<path d="M12 3.2a8.8 8.8 0 0 0 0 17.6c1.3 0 1.9-.8 1.9-1.8 0-.7-.3-1.1-.3-1.8 0-.9.8-1.6 1.8-1.6h1.4c2.3 0 3.9-1.7 3.9-4.2 0-4.5-3.9-8.2-8.7-8.2Z"/><circle cx="7.6" cy="11" r="1.1" fill="currentColor" stroke="none"/><circle cx="10" cy="7.3" r="1.1" fill="currentColor" stroke="none"/><circle cx="14.4" cy="7.1" r="1.1" fill="currentColor" stroke="none"/><circle cx="17.1" cy="10.2" r="1.1" fill="currentColor" stroke="none"/>',
  sliders:
    '<path d="M4 7h7M15 7h5M4 12h3M11 12h9M4 17h9M17 17h3"/><circle cx="13" cy="7" r="2"/><circle cx="9" cy="12" r="2"/><circle cx="15" cy="17" r="2"/>',
  equalizer:
    '<path d="M5 20V10M9.7 20V4M14.3 20V13M19 20V7"/>',
  info:
    '<circle cx="12" cy="12" r="9"/><path d="M12 10.6v5.6M12 7.4h.01"/>',
  tv:
    '<rect x="2.8" y="4.2" width="18.4" height="12.4" rx="2.2"/><path d="M8 21h8M12 16.6V21"/>',
  phone:
    '<rect x="6.8" y="2.6" width="10.4" height="18.8" rx="2.4"/><path d="M10.6 5.2h2.8M11 18.4h2"/>',
  download:
    '<path d="M12 3.6v11.2M7.6 10.6 12 15l4.4-4.4"/><path d="M4.4 18.4v1a1 1 0 0 0 1 1h13.2a1 1 0 0 0 1-1v-1"/>',
  share:
    '<circle cx="17.5" cy="5.8" r="2.6"/><circle cx="6.5" cy="12" r="2.6"/><circle cx="17.5" cy="18.2" r="2.6"/><path d="m8.8 10.7 6.4-3.6M8.8 13.3l6.4 3.6"/>',
  cloud:
    '<path d="M7.4 18.4a4.4 4.4 0 0 1-.5-8.8 5.8 5.8 0 0 1 11.2 1.7 3.6 3.6 0 0 1-.8 7.1H7.4Z"/>',
  star:
    '<path d="m12 3.2 2.65 5.4 5.95.86-4.3 4.2 1.02 5.93L12 16.8l-5.32 2.79L7.7 13.66l-4.3-4.2 5.95-.86L12 3.2Z"/>',
  disc:
    '<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="2.4"/><path d="M12 3.2a8.8 8.8 0 0 1 0 17.6" opacity=".35"/>',
  mic:
    '<rect x="8.6" y="2.8" width="6.8" height="11.2" rx="3.4"/><path d="M5.6 11.2a6.4 6.4 0 0 0 12.8 0M12 17.6v3.6M9 21.2h6"/>',
  sparkles:
    '<path d="M12 3.2 13.7 8l4.8 1.7-4.8 1.7L12 16.2l-1.7-4.8L5.5 9.7 10.3 8 12 3.2Z"/><path d="M18.6 15.2l.8 2.2 2.2.8-2.2.8-.8 2.2-.8-2.2-2.2-.8 2.2-.8.8-2.2Z"/>',
  album:
    '<rect x="3.2" y="3.2" width="17.6" height="17.6" rx="3"/><circle cx="12" cy="12" r="4.2"/><circle cx="12" cy="12" r="1" fill="currentColor" stroke="none"/>',
  artist:
    '<circle cx="12" cy="7.4" r="3.4"/><path d="M5 19.8c.6-3.2 3.4-5.2 7-5.2 1 0 2 .2 2.8.6"/><circle cx="18.2" cy="16.8" r="2.6"/><path d="M20.8 16.8v-4.2l-3.4.8"/>',
  stats:
    '<path d="M4 20V11M9.4 20V5M14.8 20v-6.4M20.2 20V8"/><path d="M3 20h18"/>',
  logout:
    '<path d="M14 4.2h4.2a1.6 1.6 0 0 1 1.6 1.6v12.4a1.6 1.6 0 0 1-1.6 1.6H14"/><path d="M9.5 8.2 5.7 12l3.8 3.8M5.7 12H15"/>',
  switch:
    '<path d="M4 7.5h13.5M14 4l3.5 3.5L14 11"/><path d="M20 16.5H6.5M10 13l-3.5 3.5L10 20"/>',
  copy:
    '<rect x="8.6" y="8.6" width="11.8" height="11.8" rx="2.2"/><path d="M15.4 8.6V5.8a2.2 2.2 0 0 0-2.2-2.2H5.8a2.2 2.2 0 0 0-2.2 2.2v7.4a2.2 2.2 0 0 0 2.2 2.2h2.8"/>',
  eye:
    '<path d="M2.6 12S6 5.8 12 5.8 21.4 12 21.4 12 18 18.2 12 18.2 2.6 12 2.6 12Z"/><circle cx="12" cy="12" r="3"/>',
  'eye-off':
    '<path d="M3 3l18 18"/><path d="M10.6 6.1A9.9 9.9 0 0 1 12 6c6 0 9.4 6 9.4 6a16 16 0 0 1-2.4 3.1M6.5 7.5A16.6 16.6 0 0 0 2.6 12S6 18 12 18c1.2 0 2.3-.2 3.3-.6"/><path d="M9.9 9.9a3 3 0 0 0 4.2 4.2"/>',
  edit:
    '<path d="M4 20h4.2L20 8.2a2.1 2.1 0 0 0 0-3l-1.2-1.2a2.1 2.1 0 0 0-3 0L4 15.8V20Z"/><path d="m14.6 5.4 4 4"/>',
  radio:
    '<circle cx="12" cy="13.2" r="2.2"/><path d="M7.8 9a6 6 0 0 0 0 8.4M16.2 9a6 6 0 0 1 0 8.4M4.9 6.1a10 10 0 0 0 0 14.2M19.1 6.1a10 10 0 0 1 0 14.2"/>',
  'wifi-off':
    '<path d="m3 3 18 18"/><path d="M8.5 15.5a5 5 0 0 1 7 0M5.2 12.2a10 10 0 0 1 3-1.8M18.8 12.2a10 10 0 0 0-4.6-2.1M2 8.9a15 15 0 0 1 4.2-2.3M22 8.9a15 15 0 0 0-7-2.6"/><circle cx="12" cy="19" r="1" fill="currentColor" stroke="none"/>',
  crown:
    '<path d="M3.4 7.6 8 11l4-6.4L16 11l4.6-3.4-1.4 10.2H4.8L3.4 7.6Z"/><path d="M5 20.4h14"/>',
  headphones:
    '<path d="M4 14.2v-1.6a8 8 0 0 1 16 0v1.6"/><rect x="3.2" y="13.4" width="4.2" height="6.6" rx="2"/><rect x="16.6" y="13.4" width="4.2" height="6.6" rx="2"/>',
  lyrics:
    '<path d="M5 5.5h14M5 10h9M5 14.5h12M5 19h7"/>',
  grid:
    '<rect x="3.4" y="3.4" width="7.2" height="7.2" rx="2"/><rect x="13.4" y="3.4" width="7.2" height="7.2" rx="2"/><rect x="3.4" y="13.4" width="7.2" height="7.2" rx="2"/><rect x="13.4" y="13.4" width="7.2" height="7.2" rx="2"/>',
  image:
    '<rect x="3.2" y="4.4" width="17.6" height="15.2" rx="2.6"/><circle cx="8.4" cy="9.4" r="1.6"/><path d="m4.6 17.6 4.8-4.6 3.4 3.2 2.6-2.4 4 3.8"/>',
  link:
    '<path d="M10.2 13.8a4 4 0 0 0 5.7 0l2.4-2.4a4 4 0 1 0-5.7-5.7l-1.2 1.2"/><path d="M13.8 10.2a4 4 0 0 0-5.7 0l-2.4 2.4a4 4 0 1 0 5.7 5.7l1.2-1.2"/>',
  keyboard:
    '<rect x="2.8" y="6.2" width="18.4" height="11.6" rx="2.4"/><path d="M6.4 9.6h.01M9.6 9.6h.01M12.8 9.6h.01M16 9.6h.01M6.4 12.6h.01M9.6 12.6h.01M12.8 12.6h.01M16 12.6h.01M7.4 15.4h9.2"/>',
  power:
    '<path d="M12 3.4v8"/><path d="M6.6 6.6a7.6 7.6 0 1 0 10.8 0"/>',
  pin:
    '<path d="M12 21s6.6-5.6 6.6-10.4a6.6 6.6 0 1 0-13.2 0C5.4 15.4 12 21 12 21Z"/><circle cx="12" cy="10.4" r="2.4"/>',
  fire:
    '<path d="M13.2 3c.6 4.4-3.2 5.3-3.2 8.2 0 1.4.9 2.4 2.1 2.4 2.2 0 3-2.3 2.5-4.3 2.3 1.5 4 3.8 4 6.4 0 3.5-2.9 5.6-6.9 5.6S5 19.6 5 16.1C5 10.3 11.3 8.9 13.2 3Z"/>',
  calendar:
    '<rect x="3.6" y="5.2" width="16.8" height="15.2" rx="2.4"/><path d="M7.6 3.2v4M16.4 3.2v4M3.6 10h16.8"/><path d="M7.8 14h2M11 14h2M14.2 14h2M7.8 17.4h2M11 17.4h2"/>',
  'play-circle':
    '<circle cx="12" cy="12" r="9"/><path d="M10 8.6 15.4 12 10 15.4V8.6Z" fill="currentColor" stroke="none"/>',
  'pause-circle':
    '<circle cx="12" cy="12" r="9"/><path d="M9.6 8.4v7.2M14.4 8.4v7.2"/>',
  loader:
    '<path d="M12 3.2v3.4M12 17.4v3.4M3.2 12h3.4M17.4 12h3.4M5.8 5.8l2.4 2.4M15.8 15.8l2.4 2.4M18.2 5.8l-2.4 2.4M8.2 15.8l-2.4 2.4"/>',
  circle: '<circle cx="12" cy="12" r="8.6"/>',
  dot: '<circle cx="12" cy="12" r="3.2" fill="currentColor" stroke="none"/>',
  alert:
    '<path d="M12 3.6 21 19.4H3L12 3.6Z"/><path d="M12 9.4v4.2M12 16.6h.01"/>',
  help:
    '<circle cx="12" cy="12" r="9"/><path d="M9.6 9.4a2.5 2.5 0 0 1 4.9.6c0 1.7-2.5 2-2.5 3.6M12 17h.01"/>',
  external:
    '<path d="M14 4h6v6M20 4l-9 9"/><path d="M18 14v4.8a1.8 1.8 0 0 1-1.8 1.8H5.2A1.8 1.8 0 0 1 3.4 18.8V7.8A1.8 1.8 0 0 1 5.2 6H10"/>',
  filter:
    '<path d="M3.4 5.4h17.2l-6.6 7.6v6.4l-4 2v-8.4L3.4 5.4Z"/>',
  sort:
    '<path d="M7 4v16M4 17l3 3 3-3M17 20V4M14 7l3-3 3 3"/>',
  scan:
    '<path d="M4 8.4V5.6A1.6 1.6 0 0 1 5.6 4h2.8M15.6 4h2.8A1.6 1.6 0 0 1 20 5.6v2.8M20 15.6v2.8a1.6 1.6 0 0 1-1.6 1.6h-2.8M8.4 20H5.6A1.6 1.6 0 0 1 4 18.4v-2.8"/><path d="M4 12h16"/>',
  storage:
    '<ellipse cx="12" cy="6" rx="7.6" ry="3"/><path d="M4.4 6v12c0 1.7 3.4 3 7.6 3s7.6-1.3 7.6-3V6"/><path d="M4.4 12c0 1.7 3.4 3 7.6 3s7.6-1.3 7.6-3"/>',
  lock:
    '<rect x="4.8" y="10.2" width="14.4" height="10.4" rx="2.4"/><path d="M8.2 10.2V7.4a3.8 3.8 0 0 1 7.6 0v2.8"/>',
  unlock:
    '<rect x="4.8" y="10.2" width="14.4" height="10.4" rx="2.4"/><path d="M8.2 10.2V7.4a3.8 3.8 0 0 1 7.2-1.6"/>',
  drag: '<path d="M8 7h.01M8 12h.01M8 17h.01M16 7h.01M16 12h.01M16 17h.01"/>',
  wave:
    '<path d="M3.4 12h2.2M7.4 8.4v7.2M10.6 5.6v12.8M13.8 8.4v7.2M17 10.4v3.2M20.2 12h.4"/>',
  timer:
    '<circle cx="12" cy="13.4" r="7.4"/><path d="M12 9.8v4l2.6 1.6M9.6 2.8h4.8M12 2.8v3.2"/>',
  headset:
    '<path d="M4.4 13.6v-1.2a7.6 7.6 0 0 1 15.2 0v1.2"/><path d="M4.4 13.2h2.2v5.2H5.2a2 2 0 0 1-2-2v-1.2a2 2 0 0 1 1.2-2ZM19.6 13.2h-2.2v5.2h1.4a2 2 0 0 0 2-2v-1.2a2 2 0 0 0-1.2-2Z"/><path d="M19.6 18.4v.6a2.4 2.4 0 0 1-2.4 2.4h-2.4"/>',
  tag:
    '<path d="M3.6 10.6V4.8a1.2 1.2 0 0 1 1.2-1.2h5.8l9.2 9.2a1.7 1.7 0 0 1 0 2.4l-4.6 4.6a1.7 1.7 0 0 1-2.4 0l-9.2-9.2Z"/><circle cx="8" cy="8" r="1.3"/>',
  code: '<path d="m8 7-5 5 5 5M16 7l5 5-5 5M13.6 4.4l-3.2 15.2"/>'
}

export function hasIcon(name: string): boolean {
  return Object.prototype.hasOwnProperty.call(ICONS, name)
}
