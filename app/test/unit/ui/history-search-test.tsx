import assert from 'node:assert/strict'
import { it, mock } from 'node:test'
import * as React from 'react'
import { Repository } from '../../../src/models/repository'
import { HistorySearch } from '../../../src/ui/history/history-search'
import { CompareSidebar } from '../../../src/ui/history/compare'
import { HistoryTabMode } from '../../../src/lib/app-state'
import { setupFixtureRepository } from '../../helpers/repositories'
import { fireEvent, render, screen, waitFor } from '../../helpers/ui/render'

it('does not force search results back to the top on each render', () => {
  const sidebar = new CompareSidebar(
    Object.assign(Object.create(null), {
      repository: new Repository('/test', 1, null, false),
      compareState: { formState: { kind: HistoryTabMode.History } },
      compareListScrollTop: 350,
    })
  )
  const results = sidebar['renderSearchResults'](
    ['abc'],
    () => {},
    '',
    new Map()
  )
  assert.equal(results.props.compareListScrollTop, undefined)
  assert.equal(sidebar['renderCommitList']().props.compareListScrollTop, 350)
})

it('pages All branches and leaves it when showing the full history', async t => {
  const path = await setupFixtureRepository(t, 'repository-with-105-commits')
  const repository = new Repository(path, 1, null, false)
  const ref = React.createRef<HistorySearch>()
  const active = mock.fn()
  const dispatcher = Object.assign(Object.create(null), {
    setHistorySearchActive: active,
    addCommitsToLookup: () => {},
  })
  render(
    <HistorySearch
      ref={ref}
      repository={repository}
      dispatcher={dispatcher}
      filePath={null}
      onFilePathCleared={() => {}}
      onCompareClicked={() => {}}
      renderResults={(shas, scroll) => (
        <button onClick={() => scroll(90, 99)}>{shas.length} results</button>
      )}
    >
      <div>Full history</div>
    </HistorySearch>
  )
  fireEvent.click(screen.getByLabelText('Search options'))
  fireEvent.click(screen.getByText('All branches'))
  const page = await screen.findByText('100 results', {}, { timeout: 5000 })
  fireEvent.click(page)
  await screen.findByText('105 results', {}, { timeout: 5000 })
  ref.current?.clear()
  await waitFor(() => assert.ok(screen.getByText('Full history')))
  assert.deepEqual(active.mock.calls.at(-1)?.arguments, [repository, false])
})
