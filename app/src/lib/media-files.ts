import * as Path from 'path'
import { isConvertedDiff } from './git/textconv'

/** Audio and video the diff plays before and after, by extension. */
const audio: Record<string, string> = {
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

/** Chromium plays mp4 (H.264), webm and ogv; mov and mkv only with those codecs. */
const video: Record<string, string> = {
  '.mp4': 'video/mp4',
  '.m4v': 'video/mp4',
  '.webm': 'video/webm',
  '.ogv': 'video/ogg',
  '.mov': 'video/mp4',
  '.mkv': 'video/webm',
}

export const mediaTypes: Record<string, string> = { ...audio, ...video }

export const isMediaFile = (path: string) =>
  Path.extname(path).toLowerCase() in mediaTypes

/** Shown read-only in the whole-file view: a player, or a converted document. */
export const isReadOnlyFile = (path: string) =>
  isMediaFile(path) || isConvertedDiff(path)
