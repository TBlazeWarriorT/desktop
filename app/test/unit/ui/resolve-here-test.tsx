import assert from 'node:assert/strict'
import { it, mock } from 'node:test'
import * as React from 'react'
import { Repository } from '../../../src/models/repository'
import { ChangesSelectionKind } from '../../../src/lib/app-state'
import { selectWorkingDirectoryFiles } from '../../../src/lib/stores/updates/changes-state'
import { DiffSelection, DiffSelectionType } from '../../../src/models/diff'
import {
  AppFileStatusKind,
  GitStatusEntry,
  UnmergedEntrySummary,
  WorkingDirectoryFileChange,
} from '../../../src/models/status'
import { renderUnmergedFile } from '../../../src/ui/lib/conflicts/unmerged-file'
import { fireEvent, render, screen } from '../../helpers/ui/render'
import { createState } from '../../helpers/changes-state-helper'

it('targets only the requested file and leaves ordinary selections alone', () => {
  const file = new WorkingDirectoryFileChange(
    'folder/test.txt',
    { kind: AppFileStatusKind.Modified, conflictMarkerCount: 3 },
    DiffSelection.fromInitialSelection(DiffSelectionType.All)
  )
  const state = createState({})
  const { selection } = selectWorkingDirectoryFiles(state, [file], true)
  assert(selection.kind === ChangesSelectionKind.WorkingDirectory)
  assert.deepEqual(selection.selectedFileIDs, [file.id])
  assert.equal(selection.openConflictEditor?.path, file.path)
  const ordinary = selectWorkingDirectoryFiles({ ...state, selection }, [file])
  assert(ordinary.selection.kind === ChangesSelectionKind.WorkingDirectory)
  assert.equal(ordinary.selection.openConflictEditor, undefined)
})

it('offers Resolve here only for outstanding text conflicts, even without an external editor', () => {
  const resolve = mock.fn()
  const row = (conflictMarkerCount: number) =>
    renderUnmergedFile({
      path: 'folder/test.txt',
      repository: new Repository('/test', 1, null, false),
      dispatcher: Object.create(null),
      status: {
        kind: AppFileStatusKind.Conflicted,
        entry: {
          kind: 'conflicted',
          action: UnmergedEntrySummary.BothModified,
          us: GitStatusEntry.UpdatedButUnmerged,
          them: GitStatusEntry.UpdatedButUnmerged,
        },
        conflictMarkerCount,
      },
      resolvedExternalEditor: null,
      openFileInExternalEditor: () => assert.fail('opened external editor'),
      onResolveHere: resolve,
      isFileResolutionOptionsMenuOpen: false,
      setIsFileResolutionOptionsMenuOpen: () => {},
    })
  const view = render(<ul>{row(3)}</ul>)
  fireEvent.click(screen.getByText('Resolve here'))
  assert.equal(resolve.mock.callCount(), 1)
  view.rerender(<ul>{row(0)}</ul>)
  assert.equal(screen.queryByText('Resolve here'), null)
})
