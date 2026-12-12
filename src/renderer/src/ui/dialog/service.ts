import { reactive, readonly } from 'vue'

/**
 * 全局统一弹窗服务（1.6.0）
 *
 * 设计目标：
 * - 一个宿主组件渲染所有弹窗，避免每个页面各自挂一套 naive-ui Dialog（掉帧、样式不统一）
 * - Promise 化 API：`await appDialog.confirm(...)`，替代 onPositiveClick 回调嵌套
 * - 动画只用 transform / opacity，GPU 合成，低端机不掉帧
 * - 队列化：连续调用不会叠层，弹窗之间按顺序出现
 */

export type DialogKind = 'alert' | 'confirm' | 'prompt' | 'actions'

export interface DialogActionItem {
  key: string
  label: string
  description?: string
  icon?: string
  tone?: 'default' | 'danger'
  disabled?: boolean
}

export interface DialogRequest {
  id: number
  kind: DialogKind
  title: string
  message: string
  confirmText: string
  cancelText: string
  danger: boolean
  dismissible: boolean
  placeholder: string
  defaultValue: string
  actions: DialogActionItem[]
  resolve: (value: unknown) => void
}

export interface BaseDialogOptions {
  title?: string
  message?: string
  confirmText?: string
  cancelText?: string
  danger?: boolean
  dismissible?: boolean
}

export interface PromptOptions extends BaseDialogOptions {
  placeholder?: string
  defaultValue?: string
}

export interface ActionsOptions {
  title?: string
  message?: string
  actions: DialogActionItem[]
  dismissible?: boolean
}

interface DialogState {
  current: DialogRequest | null
}

const state = reactive<DialogState>({ current: null })
const queue: DialogRequest[] = []
let seq = 0

export const dialogState = readonly(state)

function createRequest(
  kind: DialogKind,
  options: BaseDialogOptions & Partial<PromptOptions> & { actions?: DialogActionItem[] },
  resolve: (value: unknown) => void
): DialogRequest {
  return {
    id: ++seq,
    kind,
    title: options.title || '',
    message: options.message || '',
    confirmText: options.confirmText || (kind === 'alert' ? '知道了' : '确定'),
    cancelText: options.cancelText || '取消',
    danger: options.danger === true,
    dismissible: options.dismissible !== false,
    placeholder: options.placeholder || '',
    defaultValue: options.defaultValue || '',
    actions: options.actions || [],
    resolve
  }
}

function enqueue(request: DialogRequest): void {
  if (state.current) {
    queue.push(request)
    return
  }
  state.current = request
}

/** 关闭当前弹窗并调度下一个（留出退场动画时间） */
export function settleDialog(value: unknown): void {
  const current = state.current
  if (!current) return
  state.current = null
  current.resolve(value)
  if (queue.length) {
    const next = queue.shift()!
    window.setTimeout(() => {
      if (!state.current) state.current = next
    }, 190)
  }
}

/** 取消当前弹窗（不触发 resolve 之外的副作用） */
export function dismissDialog(): void {
  const current = state.current
  if (!current || !current.dismissible) return
  settleDialog(current.kind === 'prompt' ? null : false)
}

export function appAlert(message: string, options: BaseDialogOptions = {}): Promise<void> {
  return new Promise((resolve) => {
    enqueue(createRequest('alert', { title: options.title || '提示', message, ...options }, () => resolve()))
  })
}

export function appConfirm(
  message: string,
  options: BaseDialogOptions = {}
): Promise<boolean> {
  return new Promise((resolve) => {
    enqueue(createRequest('confirm', { title: options.title || '请确认', message, ...options }, (v) => resolve(v === true)))
  })
}

export function appPrompt(
  message: string,
  options: PromptOptions = {}
): Promise<string | null> {
  return new Promise((resolve) => {
    enqueue(
      createRequest('prompt', { title: options.title || '请输入', message, ...options }, (v) =>
        resolve(typeof v === 'string' ? v : null)
      )
    )
  })
}

export function appActions(options: ActionsOptions): Promise<string | null> {
  return new Promise((resolve) => {
    enqueue(
      createRequest('actions', { title: options.title || '', message: options.message || '', actions: options.actions }, (v) =>
        resolve(typeof v === 'string' ? v : null)
      )
    )
  })
}

export const appDialog = {
  alert: appAlert,
  confirm: appConfirm,
  prompt: appPrompt,
  actions: appActions,
  dismiss: dismissDialog,
  get isOpen(): boolean {
    return state.current !== null
  }
}
