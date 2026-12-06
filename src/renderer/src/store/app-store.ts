import { create } from 'zustand'
import type {
  AccountView,
  AppInfo,
  BloggerListItem,
  CollectionSettings,
  CollectionTarget,
  CollectionTaskState,
  InviteItem,
  LicenseInfo,
  LinkConversionItem
} from '@shared/models'
import { DEFAULT_SETTINGS } from '@domain/migration'
import { createIdleTaskState } from '@domain/task-machine'

const upsertById = <T extends { id: string }>(list: T[], item: T): T[] => {
  const index = list.findIndex((entry) => entry.id === item.id)
  if (index < 0) return [...list, item]
  const next = list.slice()
  next[index] = item
  return next
}

interface AppState {
  ready: boolean
  loading: boolean
  appInfo: AppInfo | null
  license: LicenseInfo | null
  licenseError: string
  accounts: AccountView[]
  settings: CollectionSettings
  task: CollectionTaskState
  draftTargets: CollectionTarget[]
  // Persistent workspace states so sidebar navigation never drops work
  bloggerItems: BloggerListItem[]
  bloggerMaxPages: number
  bloggerCaptured: boolean
  bloggerAccountId: string
  linkSource: string
  linkItems: LinkConversionItem[]
  inviteItems: InviteItem[]
  inviteCaptured: boolean
  inviteAccountId: string
  initialize: () => Promise<void>
  setLicense: (license: LicenseInfo | null, error?: string) => void
  setAccounts: (accounts: AccountView[]) => void
  upsertAccount: (account: AccountView) => void
  reloadAccounts: () => Promise<boolean>
  setSettings: (settings: CollectionSettings) => void
  persistSettings: (settings: CollectionSettings) => Promise<{ ok: boolean; error?: string }>
  setTask: (task: CollectionTaskState) => void
  setDraftTargets: (targets: CollectionTarget[]) => void
  setBloggerItems: (items: BloggerListItem[] | ((prev: BloggerListItem[]) => BloggerListItem[])) => void
  setBloggerMaxPages: (pages: number) => void
  setBloggerCaptured: (captured: boolean) => void
  setBloggerAccountId: (accountId: string) => void
  setLinkSource: (source: string) => void
  setLinkItems: (items: LinkConversionItem[] | ((prev: LinkConversionItem[]) => LinkConversionItem[])) => void
  setInviteItems: (items: InviteItem[] | ((prev: InviteItem[]) => InviteItem[])) => void
  setInviteCaptured: (captured: boolean) => void
  setInviteAccountId: (accountId: string) => void
}

export const useAppStore = create<AppState>((set) => ({
  ready: false,
  loading: true,
  appInfo: null,
  license: null,
  licenseError: '',
  accounts: [],
  settings: DEFAULT_SETTINGS,
  task: createIdleTaskState(),
  draftTargets: [],
  bloggerItems: [],
  bloggerMaxPages: 500,
  bloggerCaptured: false,
  bloggerAccountId: '',
  linkSource: '',
  linkItems: [],
  inviteItems: [],
  inviteCaptured: false,
  inviteAccountId: '',

  initialize: async () => {
    set({ loading: true })
    // Load all fast local data first so the workspace renders immediately without blocking on remote auth
    const [appInfo, localLicense, accounts, settings, task] = await Promise.all([
      window.desktop.app.getInfo(),
      window.desktop.license.getInfo(),
      window.desktop.accounts.list(),
      window.desktop.settings.get(),
      window.desktop.collection.getState()
    ])

    const cachedLicense =
      localLicense.ok && localLicense.data && localLicense.data.daysRemaining > 0
        ? localLicense.data
        : null

    if (cachedLicense) {
      set({
        ready: true,
        loading: false,
        appInfo: appInfo.ok ? appInfo.data : null,
        license: cachedLicense,
        licenseError: '',
        accounts: accounts.ok ? accounts.data : [],
        settings: settings.ok ? settings.data : DEFAULT_SETTINGS,
        task: task.ok ? task.data : createIdleTaskState()
      })
      // Perform online license verification silently in the background
      void window.desktop.license.verify().then((verified) => {
        if (verified.ok) {
          set({ license: verified.data, licenseError: '' })
        } else if (verified.error.code !== 'NETWORK') {
          set({ license: null, licenseError: verified.error.message })
        }
      })
      return
    }

    const verified = await window.desktop.license.verify()
    set({
      ready: true,
      loading: false,
      appInfo: appInfo.ok ? appInfo.data : null,
      license: verified.ok ? verified.data : null,
      licenseError: verified.ok ? '' : verified.error.message,
      accounts: accounts.ok ? accounts.data : [],
      settings: settings.ok ? settings.data : DEFAULT_SETTINGS,
      task: task.ok ? task.data : createIdleTaskState()
    })
  },

  setLicense: (license, licenseError = '') => set({ license, licenseError }),
  setAccounts: (accounts) => set({ accounts }),
  upsertAccount: (account) => set((state) => ({ accounts: upsertById(state.accounts, account) })),
  reloadAccounts: async () => {
    const result = await window.desktop.accounts.list()
    if (!result.ok) return false
    set({ accounts: result.data })
    return true
  },
  setSettings: (settings) => set({ settings }),
  persistSettings: async (settings) => {
    const result = await window.desktop.settings.save(settings)
    if (!result.ok) return { ok: false, error: result.error.message }
    set({ settings: result.data })
    return { ok: true }
  },
  setTask: (task) => set({ task }),
  setDraftTargets: (draftTargets) => set({ draftTargets }),
  setBloggerItems: (items) =>
    set((state) => ({
      bloggerItems: typeof items === 'function' ? items(state.bloggerItems) : items
    })),
  setBloggerMaxPages: (bloggerMaxPages) => set({ bloggerMaxPages }),
  setBloggerCaptured: (bloggerCaptured) => set({ bloggerCaptured }),
  setBloggerAccountId: (bloggerAccountId) => set({ bloggerAccountId }),
  setLinkSource: (linkSource) => set({ linkSource }),
  setLinkItems: (items) =>
    set((state) => ({
      linkItems: typeof items === 'function' ? items(state.linkItems) : items
    })),
  setInviteItems: (items) =>
    set((state) => ({
      inviteItems: typeof items === 'function' ? items(state.inviteItems) : items
    })),
  setInviteCaptured: (inviteCaptured) => set({ inviteCaptured }),
  setInviteAccountId: (inviteAccountId) => set({ inviteAccountId })
}))

interface ToastMessage {
  id: string
  kind: 'success' | 'warning' | 'error' | 'info'
  title: string
  message: string
}

interface ToastState {
  messages: ToastMessage[]
  push: (toast: Omit<ToastMessage, 'id'>) => void
  dismiss: (id: string) => void
  pause: (id: string) => void
  resume: (id: string) => void
}

const MAX_TOASTS = 4
const TOAST_TTL_MS = 3600
const toastTimers = new Map<string, number>()

const clearToastTimer = (id: string): void => {
  const timer = toastTimers.get(id)
  if (timer !== undefined) {
    window.clearTimeout(timer)
    toastTimers.delete(id)
  }
}

export const useToastStore = create<ToastState>((set, get) => {
  const scheduleDismiss = (id: string, delay = TOAST_TTL_MS): void => {
    clearToastTimer(id)
    const timer = window.setTimeout(() => {
      toastTimers.delete(id)
      set((state) => ({ messages: state.messages.filter((item) => item.id !== id) }))
    }, delay)
    toastTimers.set(id, timer)
  }

  return {
    messages: [],
    push: (toast) => {
      const id = crypto.randomUUID()
      set((state) => {
        const next = [...state.messages, { ...toast, id }]
        if (next.length > MAX_TOASTS) {
          for (const dropped of next.slice(0, next.length - MAX_TOASTS)) {
            clearToastTimer(dropped.id)
          }
          return { messages: next.slice(-MAX_TOASTS) }
        }
        return { messages: next }
      })
      scheduleDismiss(id)
    },
    dismiss: (id) => {
      clearToastTimer(id)
      set((state) => ({ messages: state.messages.filter((item) => item.id !== id) }))
    },
    pause: (id) => {
      clearToastTimer(id)
    },
    resume: (id) => {
      if (get().messages.some((item) => item.id === id)) {
        scheduleDismiss(id, 1800)
      }
    }
  }
})
