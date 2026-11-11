import * as React from 'react'
import { Image } from '../../models/diff'
import { formatBytes } from '../lib/bytes'

interface IMediaDiffProps {
  /** Missing when the file was added. */
  readonly previous?: Image
  /** Missing when the file was deleted. */
  readonly current?: Image
}

/** Audio or video, old and new versions as players, laid out like the image two-up. */
export class MediaDiff extends React.Component<IMediaDiffProps> {
  public render() {
    const { previous, current } = this.props
    return (
      <div className="panel image media-diff" id="diff">
        <div className="image-diff-container">
          <div className="image-diff-two-up">
            {previous && (
              <MediaVersion
                className="image-diff-previous"
                label={current ? 'Before' : 'Deleted'}
                media={previous}
              />
            )}
            {current && (
              <MediaVersion
                className="image-diff-current"
                label={previous ? 'After' : 'Added'}
                media={current}
              />
            )}
          </div>
        </div>
      </div>
    )
  }
}

interface IMediaVersionProps {
  readonly className: string
  readonly label: string
  readonly media: Image
}

interface IMediaVersionState {
  readonly duration: number | null
  /** Width x height, for video. */
  readonly size: string | null
  readonly error: boolean
}

export class MediaVersion extends React.Component<
  IMediaVersionProps,
  IMediaVersionState
> {
  public state: IMediaVersionState = {
    duration: null,
    size: null,
    error: false,
  }

  public componentDidUpdate(prevProps: IMediaVersionProps) {
    if (prevProps.media !== this.props.media) {
      this.setState({ duration: null, size: null, error: false })
    }
  }

  public render() {
    const { className, label, media } = this.props
    const { duration, size, error } = this.state
    const props = {
      controls: true,
      preload: 'metadata',
      src: `data:${media.mediaType};base64,${media.contents}`,
      onLoadedMetadata: this.onLoadedMetadata,
      onError: this.onError,
    }
    return (
      <div className={className}>
        {label && <div className="image-diff-header">{label}</div>}
        {error ? (
          <div>This format or codec can't be played here.</div>
        ) : media.mediaType.startsWith('video/') ? (
          <video {...props} />
        ) : (
          <audio {...props} />
        )}
        <div className="image-diff-footer">
          {duration !== null && (
            <>
              <span className="strong">Length:</span> {formatDuration(duration)}{' '}
              |{' '}
            </>
          )}
          {size !== null && (
            <>
              <span className="strong">Size:</span> {size} |{' '}
            </>
          )}
          <span className="strong">File:</span> {formatBytes(media.bytes, 2)}
        </div>
      </div>
    )
  }

  private onLoadedMetadata = (
    event: React.SyntheticEvent<HTMLMediaElement>
  ) => {
    const element = event.currentTarget
    const duration = isFinite(element.duration) ? element.duration : null
    const size =
      element instanceof HTMLVideoElement && element.videoWidth > 0
        ? `${element.videoWidth}×${element.videoHeight}`
        : null
    this.setState({ duration, size })
  }

  private onError = () => {
    this.setState({ error: true })
  }
}

function formatDuration(seconds: number) {
  const s = Math.round(seconds)
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`
}
