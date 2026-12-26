import assert from 'node:assert/strict'
import { writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { describe, it } from 'node:test'
import { DiffParser } from '../../src/lib/diff-parser'
import { getWorkingDirectoryDiff } from '../../src/lib/git'
import { DiffType } from '../../src/models/diff'
import {
  getFileContents,
  getHighlightFragments,
} from '../../src/ui/diff/syntax-highlighting'
import { IHighlightRequest, ITokens } from '../../src/lib/highlighter/types'
import { setupEmptyRepository } from '../helpers/repositories'
import { makeCommit } from '../helpers/repository-scaffolding'
import { getStatusOrThrow } from '../helpers/status'

const patch = (hunks: string) =>
  new DiffParser().parse(
    'diff --git a/f.js b/f.js\n--- a/f.js\n+++ b/f.js\n' + hunks
  ).hunks

describe('Highlighting distant changes', () => {
  it('uses the patch past the read limit on disk and in Git', async t => {
    const repo = await setupEmptyRepository(t)
    const prefix = ('// ' + 'x'.repeat(100) + '\n').repeat(11000)
    const path = 'large.js'
    await makeCommit(repo, {
      entries: [{ path, contents: prefix + 'const value = 1\n' }],
    })
    await writeFile(join(repo.path, path), prefix + 'const value = 2\n')
    const [file] = (await getStatusOrThrow(repo)).workingDirectory.files
    const diff = await getWorkingDirectoryDiff(repo, file)
    assert.equal(diff.kind, DiffType.Text)
    const contents = await getFileContents(repo, file)
    assert.equal(contents.oldTruncated, true)
    assert.equal(contents.newTruncated, true)
    assert.equal(contents.canBeExpanded, false)
    const old = getHighlightFragments(
      diff.hunks,
      'oldLineNumber',
      contents.oldContents.length
    )
    const current = getHighlightFragments(
      diff.hunks,
      'newLineNumber',
      contents.newContents.length
    )
    assert.equal(old[0].lines[11000 - old[0].start], 'const value = 1')
    assert.equal(current[0].lines[11000 - current[0].start], 'const value = 2')
  })

  it('keeps context and maps each side back to its own line numbers', () => {
    const hunks = patch(
      '@@ -2 +2 @@\n-before\n+after\n' +
        '@@ -999999,2 +1000000,3 @@\n context\r\n-old\n+new\n+added\n'
    )
    assert.deepEqual(getHighlightFragments(hunks, 'oldLineNumber', 100), [
      { start: 999998, lines: ['context', 'old'] },
    ])
    assert.deepEqual(getHighlightFragments(hunks, 'newLineNumber', 100), [
      { start: 999999, lines: ['context', 'new', 'added'] },
    ])
  })

  it('completes a partial line and bounds the extra text sent to the worker', () => {
    const hunks = patch(
      '@@ -9,2 +9,3 @@\n context\n-old\n+complete\n+' +
        'x'.repeat(131072) +
        '\n'
    )
    assert.deepEqual(getHighlightFragments(hunks, 'newLineNumber', 10), [
      { start: 9, lines: ['complete'] },
    ])
  })

  it('starts a fresh syntax state after a gap and preserves the prefix', async () => {
    const { onmessage, postMessage } = globalThis
    let result: ITokens = {}
    Object.assign(globalThis, {
      onmessage: null,
      postMessage: (tokens: ITokens) => {
        result = tokens
      },
    })
    try {
      await import('../../src/highlighter/index')
      const data: IHighlightRequest = {
        contentLines: ['/* open', 'par'],
        basename: 'f.js',
        extension: '.js',
        tabSize: 4,
        lines: [0, 1, 800000, 999999],
        fragments: [
          { start: 1, lines: ['partial */'] },
          { start: 800000, lines: ['/* open again'] },
          { start: 999999, lines: ['const answer = 42'] },
        ],
      }
      await globalThis.onmessage?.call(
        window,
        new MessageEvent('message', { data })
      )
      assert.equal(result[0][0].token, 'comment')
      assert.equal(result[1][0].length, 'partial */'.length)
      assert.equal(result[800000][0].token, 'comment')
      assert.equal(result[999999][0].token, 'keyword')
    } finally {
      Object.assign(globalThis, { onmessage, postMessage })
    }
  })
})
