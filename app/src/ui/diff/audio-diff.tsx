import * as React from 'react'
import { Image } from '../../models/diff'
import { formatBytes } from '../lib/bytes'

interface IAudioDiffProps {
  /** Missing when the file was added. */
  readonly previous?: Image
  /** Missing when the file was deleted. */
  readonly current?: Image
}

/** An audio file's old and new versions as players, laid out like the image two-up. */
export class AudioDiff extends React.Component<IAudioDiffProps> {
  public render() {
    const { previous, current } = this.props
    return (
      <div className="panel image audio-diff" id="diff">
        <div className="image-diff-container">
          <div className="image-diff-two-up">
            {previous && (
              <AudioVersion
                className="image-diff-previous"
                label={current ? 'Before' : 'Deleted'}
                audio={previous}
              />
            )}
            {current && (
              <AudioVersion
                className="image-diff-current"
                label={previous ? 'After' : 'Added'}
                audio={current}
              />
            )}
          </div>
        </div>
      </div>
    )
  }
}

interface IAudioVersionProps {
  readonly className: string
  readonly label: string
  readonly audio: Image
}

class AudioVersion extends React.Component<
  IAudioVersionProps,
  { readonly duration: number | null }
> {
  public state = { duration: null }

  public componentDidUpdate(prevProps: IAudioVersionProps) {
    if (prevProps.audio !== this.props.audio && this.state.duration !== null) {
      this.setState({ duration: null })
    }
  }

  public render() {
    const { className, label, audio } = this.props
    const duration: number | null = this.state.duration
    return (
      <div className={className}>
        <div className="image-diff-header">{label}</div>
        <audio
          controls={true}
          preload="metadata"
          src={`data:${audio.mediaType};base64,${audio.contents}`}
          onLoadedMetadata={this.onLoadedMetadata}
        />
        <div className="image-diff-footer">
          {duration !== null && (
            <>
              <span className="strong">Length:</span> {formatDuration(duration)}{' '}
              |{' '}
            </>
          )}
          <span className="strong">Size:</span> {formatBytes(audio.bytes, 2)}
        </div>
      </div>
    )
  }

  private onLoadedMetadata = (
    event: React.SyntheticEvent<HTMLAudioElement>
  ) => {
    const { duration } = event.currentTarget
    this.setState({ duration: isFinite(duration) ? duration : null })
  }
}

function formatDuration(seconds: number) {
  const s = Math.round(seconds)
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`
}
