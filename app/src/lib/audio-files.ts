import * as Path from 'path'

/** Audio the diff plays before and after, by extension (Chromium decodes these). */
export const audioMediaTypes: Record<string, string> = {
  '.mp3': 'audio/mpeg',
  '.wav': 'audio/wav',
  '.ogg': 'audio/ogg',
  '.oga': 'audio/ogg',
  '.opus': 'audio/ogg',
  '.flac': 'audio/flac',
  '.m4a': 'audio/mp4',
  '.aac': 'audio/aac',
  '.weba': 'audio/webm',
}

export const isAudioFile = (path: string) =>
  Path.extname(path).toLowerCase() in audioMediaTypes
