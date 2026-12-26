import assert from 'node:assert/strict'
import { describe, it, TestContext } from 'node:test'
import { HistoryTabMode } from '../../../src/lib/app-state'
import { AppStore } from '../../../src/lib/stores/app-store'
import { GitStore } from '../../../src/lib/stores/git-store'
import { RepositoryStateCache } from '../../../src/lib/stores/repository-state-cache'
import { TipState } from '../../../src/models/tip'
import { Repository } from '../../../src/models/repository'
import {
  setupEmptyRepository,
  setupFixtureRepository,
} from '../../helpers/repositories'
import { makeCommit } from '../../helpers/repository-scaffolding'
import { shell } from '../../helpers/test-app-shell'
import { TestStatsStore } from '../../helpers/test-stats-store'

async function setup(t: TestContext, fixture?: string) {
  const repo = fixture
    ? new Repository(await setupFixtureRepository(t, fixture), -1, null, false)
    : await setupEmptyRepository(t)
  const stats = new TestStatsStore()
  const git = new GitStore(repo, shell, stats)
  const cache = new RepositoryStateCache(stats)
  const store: AppStore = Object.assign(Object.create(AppStore.prototype), {
    repositoryStateCache: cache,
    gitStoreCache: { get: () => git },
    historySearchActive: new Set<string>(),
    emitUpdate: () => {},
  })
  const commit = (path: string) =>
    makeCommit(repo, { entries: [{ path, contents: path }] })
  const refresh = async () => {
    const status = await git.loadStatus()
    assert(status?.currentTip)
    if (cache.get(repo).commitSelection.shas.length === 0) {
      store._changeCommitSelection(repo, [status.currentTip], true)
    }
    await store._executeCompare(repo, { kind: HistoryTabMode.History })
  }
  const history = () => cache.get(repo).compareState.commitSHAs
  if (!fixture) {
    await commit('initial')
  }
  await refresh()
  const initial = history()[0]
  return { repo, git, store, cache, commit, refresh, history, initial }
}

describe('History refresh', () => {
  it('reveals a search result beyond the loaded rows and selects its SHA', async t => {
    const { repo, store, git, cache, history } = await setup(
      t,
      'repository-with-105-commits'
    )
    const expected = await git.loadCommitBatch('HEAD', 0, 105)
    assert(expected)
    assert.equal(history().length, 100)
    store._setHistorySearchActive(repo, true)
    assert.equal(await store._showCommitInHistory(repo, expected[104]), 104)
    assert.deepEqual(history(), expected)
    assert.deepEqual(cache.get(repo).commitSelection.shas, [expected[104]])
  })

  it('does not repeat the root when HEAD moves before the next scroll', async t => {
    const { repo, store, commit, refresh, history, initial } = await setup(t)
    await commit('second')
    await store._loadNextCommitBatch(repo)
    assert.deepEqual(history(), [initial])
    await refresh()
    assert.equal(history().length, 2)
    assert.notEqual(history()[0], initial)
    assert.equal(history()[1], initial)
  })

  it('pages the full history even when the local log has moved ahead', async t => {
    const { repo, store, git, cache, commit, refresh, history } = await setup(t)
    await commit('second')
    await refresh()
    const expected = history()
    assert(git.tip.kind === TipState.Valid)
    await git.loadLocalCommits(git.tip.branch)
    cache.updateCompareState(repo, () => ({ commitSHAs: expected.slice(0, 1) }))
    await commit('third')
    await store._loadNextCommitBatch(repo)
    assert.deepEqual(history(), expected)
  })

  it('discards an old page that finishes after the history refresh', async t => {
    const { repo, store, git, cache, commit, refresh, history } = await setup(t)
    await commit('second')
    await refresh()
    // Simulate a one-row first page so the pending page contains the root.
    cache.updateCompareState(repo, () => ({
      commitSHAs: history().slice(0, 1),
    }))
    const load = git.loadCommitBatch.bind(git)
    t.mock.method(git, 'loadCommitBatch', async (ref: string, skip: number) => {
      const page = await load(ref, skip)
      if (skip > 0) {
        assert.equal(page?.length, 1)
        await commit('third')
        await refresh()
      }
      return page
    })
    await store._loadNextCommitBatch(repo)
    assert.deepEqual(history(), await load('HEAD', 0))
  })

  it('keeps a newer first page when an older refresh finishes last', async t => {
    const { git, commit, refresh, history } = await setup(t)
    await commit('second')
    const load = git.loadCommitBatch.bind(git)
    t.mock.method(git, 'loadCommitBatch', async (ref: string, skip: number) => {
      const page = await load(ref, skip)
      if (page?.length === 2) {
        await commit('third')
        await refresh()
      }
      return page
    })
    await refresh()
    assert.deepEqual(history(), await load('HEAD', 0))
  })

  it('does not show files from a previous selection', async t => {
    const { repo, store, cache, commit, refresh, history } = await setup(t)
    await commit('second')
    await refresh()
    const pending = store._loadChangedFilesForCurrentSelection(repo)
    store._changeCommitSelection(repo, [history()[0]], true)
    await pending
    assert.equal(cache.get(repo).commitSelection.file, null)
  })
})
