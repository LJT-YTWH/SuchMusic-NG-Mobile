/**
 * 兼容层：扫码登录实现已迁移到 `apis/netease/auth.ts`（多账号 + Cookie 清洗 + 重试）。
 * 旧代码从这里引用的函数保持原名、原语义。
 */
export {
  fetchQrKey,
  fetchQrImage,
  checkQrStatus,
  fetchLoginProfile,
  fetchLoginStatus,
  logoutNetease,
  saveLoginCookie,
  getLoginCookie,
  completeQrLogin,
  getAccounts,
  getActiveAccount,
  getActiveUserId,
  switchAccount,
  removeAccount
} from '../auth'

export type { QrCheckResponse, NeteaseAccount, NeteaseProfile } from '../auth'

/** 清空本地凭据（兼容旧调用；不调用退出接口） */
export function clearLoginCookie(): void {
  try {
    localStorage.removeItem('netease_music_cookie')
  } catch {
    /* ignore */
  }
}
