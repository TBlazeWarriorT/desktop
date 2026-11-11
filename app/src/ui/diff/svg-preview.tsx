import * as React from 'react'
import { Repository } from '../../models/repository'
import {
  AppFileStatusKind,
  CommittedFileChange,
  WorkingDirectoryFileChange,
} from '../../models/status'
import { getOldPathOrDefault } from '../../lib/get-old-path'
import { WholeFileSource, loadWholeFile } from './whole-file-lines'

export const isSvgFile = (path: string) => /\.svg$/i.test(path)

export interface ISvgVersion {
  /** Before/After over each image; empty when there is only one. */
  readonly label: string
  readonly path: string
  readonly source: WholeFileSource
}

/** The versions of a changed SVG: the old one unless added, the new unless deleted. */
export function getSvgVersions(
  file: WorkingDirectoryFileChange | CommittedFileChange
): ReadonlyArray<ISvgVersion> {
  const { kind } = file.status
  const added =
    kind === AppFileStatusKind.New || kind === AppFileStatusKind.Untracked
  const deleted = kind === AppFileStatusKind.Deleted
  const working = file instanceof WorkingDirectoryFileChange
  const versions = new Array<ISvgVersion>()
  if (!added) {
    versions.push({
      label: deleted ? 'Deleted' : 'Before',
      path: getOldPathOrDefault(file),
      source: {
        kind: 'commit',
        commitish: working ? 'HEAD' : file.parentCommitish,
      },
    })
  }
  if (!deleted) {
    versions.push({
      label: added ? 'Added' : 'After',
      path: file.path,
      source: working
        ? { kind: 'disk' }
        : { kind: 'commit', commitish: file.commitish },
    })
  }
  return versions
}

interface ISvgPreviewProps {
  readonly repository: Repository
  readonly versions: ReadonlyArray<ISvgVersion>
  /** Reloads when this changes, e.g. the diff the app reloaded. */
  readonly reloadKey?: unknown
}

interface ISvgPreviewState {
  /** A data URI per version, or null while loading or when it can't be read. */
  readonly images: ReadonlyArray<string | null>
}

/** SVGs drawn as images (an <img> runs no scripts), side by side like images. */
export class SvgPreview extends React.Component<
  ISvgPreviewProps,
  ISvgPreviewState
> {
  private loadId = 0

  public constructor(props: ISvgPreviewProps) {
    super(props)
    this.state = { images: [] }
  }

  public componentDidMount() {
    this.load()
  }

  public componentDidUpdate(prevProps: ISvgPreviewProps) {
    const key = (p: ISvgPreviewProps) =>
      JSON.stringify([p.repository.id, p.versions])
    if (
      key(prevProps) !== key(this.props) ||
      prevProps.reloadKey !== this.props.reloadKey
    ) {
      this.load()
    }
  }

  private async load() {
    const id = ++this.loadId
    const { repository, versions } = this.props
    const images = await Promise.all(
      versions.map(async v => {
        const file = await loadWholeFile(repository, v.path, v.source)
        if (file.missing || file.binary || file.truncated) {
          return null
        }
        const svg = Buffer.from(file.lines.join('\n')).toString('base64')
        return `data:image/svg+xml;base64,${svg}`
      })
    )
    if (id === this.loadId) {
      this.setState({ images })
    }
  }

  public render() {
    const { versions } = this.props
    const classes = ['image-diff-previous', 'image-diff-current']
    return (
      <div className="panel image svg-preview" id="diff">
        <div className="image-diff-container">
          <div className="image-diff-two-up">
            {versions.map((v, i) => {
              const image = this.state.images[i]
              return (
                <div
                  key={v.label}
                  className={versions.length > 1 ? classes[i] : undefined}
                >
                  {v.label && (
                    <div className="image-diff-header">{v.label}</div>
                  )}
                  {image ? (
                    <div className="image-wrapper">
                      <img src={image} alt={v.label || v.path} />
                    </div>
                  ) : (
                    image === null && <div>This SVG can't be shown.</div>
                  )}
                </div>
              )
            })}
          </div>
        </div>
      </div>
    )
  }
}
