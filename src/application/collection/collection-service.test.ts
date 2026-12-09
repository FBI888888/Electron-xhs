import { describe, expect, it } from 'vitest'
import type { Account, CollectionTaskInput, CollectionTaskState } from '../../shared/models'
import { err, ok } from '../../shared/result'
import { CollectionService, toCollectionViewState } from './collection-service'

const makeAccount = (id: string, cookies: string): Account => ({
  id,
  remark: id,
  nickname: id,
  cookies,
  email: `${id}@example.com`,
  password: 'password',
  status: 'active',
  todayUseCount: 0,
  createdAt: '2026-01-01T00:00:00.000Z',
  updatedAt: '2026-01-01T00:00:00.000Z'
})

const input: CollectionTaskInput = {
  targets: [
    {
      userId: 'target-1',
      pgyUrl: 'https://pgy.xiaohongshu.com/solar/pre-trade/blogger-detail/target-1',
      xhsUrl: 'https://www.xiaohongshu.com/user/profile/target-1'
    }
  ],
  settings: {
    schemaVersion: 1,
    output: { filename: 'test.xlsx', directory: '' },
    performanceFields: [],
    maxCount: 10,
    concurrency: 1,
    throttleMs: 0,
    splitFansProfile: false
  }
}

const runTask = async (service: CollectionService): Promise<CollectionTaskState> => {
  const terminal = new Promise<CollectionTaskState>((resolve) => {
    const unsubscribe = service.subscribe((event) => {
      if (event.type === 'state' && ['completed', 'failed', 'cancelled'].includes(event.state.status)) {
        unsubscribe()
        resolve(event.state)
      }
    })
  })
  const started = await service.start(input)
  expect(started.ok).toBe(true)
  return terminal
}

describe('CollectionService account recovery', () => {
  it('refreshes an expired account and retries without consuming quota twice', async () => {
    const original = makeAccount('account-1', 'old-cookie')
    let accounts = [original]
    let savedUsage: Account[] = []
    const usedCookies: string[] = []
    const sessions = {
      cancelRefreshes: () => undefined,
      listInternal: async () => structuredClone(accounts),
      saveUsage: async (value: Account[]) => {
        savedUsage = structuredClone(value)
      },
      refreshInternal: async () => {
        accounts = [{ ...original, cookies: 'new-cookie', status: 'active' as const }]
        return ok(accounts[0]!)
      }
    }
    const collector = {
      collect: async (_userId: string, cookies: string) => {
        usedCookies.push(cookies)
        if (cookies === 'old-cookie') throw { code: 'AUTH_EXPIRED', message: 'Cookie 已失效' }
        return { data: { name: '测试达人' }, errors: [] }
      }
    }

    const state = await runTask(new CollectionService(sessions, collector))

    expect(state.status).toBe('completed')
    expect(usedCookies).toEqual(['old-cookie', 'new-cookie'])
    expect(savedUsage[0]?.todayUseCount).toBe(1)
    expect(state.targets[0]?.snapshot?.accountId).toBe('account-1')
  })

  it('rotates to another account when refresh fails and refunds the failed reservation', async () => {
    const first = makeAccount('account-1', 'expired-cookie')
    const second = makeAccount('account-2', 'working-cookie')
    let savedUsage: Account[] = []
    const sessions = {
      cancelRefreshes: () => undefined,
      listInternal: async () => [first, second],
      saveUsage: async (value: Account[]) => {
        savedUsage = structuredClone(value)
      },
      refreshInternal: async () => err('AUTH_EXPIRED', '账号密码登录失败')
    }
    const collector = {
      collect: async (_userId: string, cookies: string) => {
        if (cookies === 'expired-cookie') throw { code: 'AUTH_EXPIRED', message: 'Cookie 已失效' }
        return { data: { name: '测试达人' }, errors: [] }
      }
    }

    const state = await runTask(new CollectionService(sessions, collector))

    expect(state.status).toBe('completed')
    expect(state.targets[0]?.snapshot?.accountId).toBe('account-2')
    expect(savedUsage.find((account) => account.id === 'account-1')?.todayUseCount).toBe(0)
    expect(savedUsage.find((account) => account.id === 'account-2')?.todayUseCount).toBe(1)
  })

  it('rejects reset while a task is running and clears a completed task', async () => {
    const sessions = {
      cancelRefreshes: () => undefined,
      listInternal: async () => [makeAccount('account-1', 'cookie')],
      saveUsage: async () => undefined,
      refreshInternal: async () => err('AUTH_EXPIRED', 'unused')
    }
    let releaseCollect: (() => void) | undefined
    const blocked = new CollectionService(sessions, {
      collect: () => new Promise((resolve) => {
        releaseCollect = () => resolve({ data: { name: '测试达人' }, errors: [] })
      })
    })
    const started = await blocked.start(input)
    expect(started.ok).toBe(true)
    expect(blocked.reset().ok).toBe(false)
    blocked.stop()
    releaseCollect?.()

    const service = new CollectionService(sessions, {
      collect: async () => ({ data: { name: '测试达人' }, errors: [] })
    })
    const completed = await runTask(service)
    expect(completed.status).toBe('completed')
    const reset = service.reset()
    expect(reset.ok).toBe(true)
    if (reset.ok) {
      expect(reset.data.status).toBe('idle')
      expect(reset.data.targets).toEqual([])
    }
  })

  it('retries only incomplete targets while preserving already-succeeded snapshots', async () => {
    const sessions = {
      cancelRefreshes: () => undefined,
      listInternal: async () => [makeAccount('account-1', 'cookie')],
      saveUsage: async () => undefined,
      refreshInternal: async () => err('AUTH_EXPIRED', 'unused')
    }
    let secondTargetAttempt = 0
    const service = new CollectionService(sessions, {
      collect: async (userId: string) => {
        if (userId === 'target-2') {
          secondTargetAttempt += 1
          if (secondTargetAttempt === 1) throw { code: 'UNAVAILABLE', message: '暂时不可用' }
        }
        return { data: { name: `达人-${userId}` }, errors: [] }
      }
    })
    const twoTargetInput: CollectionTaskInput = {
      ...input,
      targets: [
        ...input.targets,
        {
          userId: 'target-2',
          pgyUrl: 'https://pgy.xiaohongshu.com/solar/pre-trade/blogger-detail/target-2',
          xhsUrl: 'https://www.xiaohongshu.com/user/profile/target-2'
        }
      ]
    }
    const waitTerminal = (): Promise<CollectionTaskState> =>
      new Promise((resolve) => {
        const unsubscribe = service.subscribe((event) => {
          if (event.type === 'state' && ['completed', 'failed', 'cancelled'].includes(event.state.status)) {
            unsubscribe()
            resolve(event.state)
          }
        })
      })

    const firstDone = waitTerminal()
    const started = await service.start(twoTargetInput)
    expect(started.ok).toBe(true)
    const firstState = await firstDone
    expect(firstState.succeeded).toBe(1)
    expect(firstState.failed).toBe(1)

    const retryDone = waitTerminal()
    const retried = await service.retryIncomplete(input.settings)
    expect(retried.ok).toBe(true)
    const finalState = await retryDone
    expect(finalState.status).toBe('completed')
    expect(finalState.succeeded).toBe(2)
    expect(finalState.failed).toBe(0)
    expect(finalState.targets[0]?.snapshot?.data.name).toBe('达人-target-1')
    expect(finalState.targets[1]?.snapshot?.data.name).toBe('达人-target-2')
  })

  it('strips heavy snapshot payloads in getViewState while preserving summary preview and full getState', async () => {
    const sessions = {
      cancelRefreshes: () => undefined,
      listInternal: async () => [makeAccount('account-1', 'cookie')],
      saveUsage: async () => undefined,
      refreshInternal: async () => err('AUTH_EXPIRED', 'unused')
    }
    const service = new CollectionService(sessions, {
      collect: async () => ({
        data: {
          name: '测试达人',
          fansCount: 123456,
          location: '上海',
          picturePrice: 1200,
          videoPrice: 2600,
          daily_mValidRawReadFeedNum: 8500,
          coop_mValidRawReadFeedNum: 4200,
          互动率: '9.3%',
          合作笔记近30天互动率: '4.4%',
          extraHeavyBlob: 'x'.repeat(5000)
        },
        errors: []
      })
    })

    const completed = await runTask(service)
    expect(completed.status).toBe('completed')

    const fullTarget = service.getState().targets[0]
    expect(fullTarget?.snapshot?.data.extraHeavyBlob).toHaveLength(5000)

    const viewState = service.getViewState()
    const viewTarget = viewState.targets[0]
    expect(viewTarget?.snapshot).toBeUndefined()
    expect(viewTarget?.hasSnapshot).toBe(true)
    expect(viewTarget?.snapshotFieldCount).toBe(10)
    expect(viewTarget?.snapshotPreview).toEqual({
      fansCount: 123456,
      location: '上海',
      picturePrice: 1200,
      videoPrice: 2600,
      dailyReadMid: 8500,
      coopReadMid: 4200,
      dailyInteractionRate: '9.3%',
      coopInteractionRate: '4.4%'
    })

    const idempotent = toCollectionViewState(viewState).targets[0]
    expect(idempotent?.hasSnapshot).toBe(true)
    expect(idempotent?.snapshotFieldCount).toBe(10)
    expect(idempotent?.snapshotPreview).toEqual(viewTarget?.snapshotPreview)
  })
})