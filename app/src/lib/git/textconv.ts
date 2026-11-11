import * as Path from 'path'
import * as Os from 'os'
import { readFile, writeFile } from 'fs/promises'
import { spawn } from 'child_process'
import { git } from './core'

/** Extensions whose diff is converted to text (no line selection), by format. */
const converters: Record<string, string> = {
  '.docx': 'docx',
  '.xlsx': 'xlsx',
  '.xlsm': 'xlsx',
  '.pptx': 'pptx',
  '.odt': 'odf',
  '.ods': 'odf',
  '.odp': 'odf',
  '.epub': 'epub',
  '.zip': 'archive',
  '.jar': 'archive',
  '.apk': 'archive',
  '.tar': 'tar',
  '.gz': 'gzip',
  '.tgz': 'gzip',
}

export const isConvertedDiff = (path: string) =>
  Path.extname(path).toLowerCase() in converters

const slash = (p: string) => p.replace(/\\/g, '/')
const script = () => Path.join(__dirname, 'static', 'textconv', 'convert.js')

/** A converted file's text, as its diff shows it, for the whole-file view. */
export function convertFile(path: string, contents: Buffer): Promise<string> {
  const format = converters[Path.extname(path).toLowerCase()]
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [script(), format, '-'], {
      env: { ...process.env, ELECTRON_RUN_AS_NODE: '1' },
      windowsHide: true,
    })
    const out = new Array<Buffer>()
    child.stdout.on('data', (chunk: Buffer) => out.push(chunk))
    child.on('error', reject)
    child.on('close', () => resolve(Buffer.concat(out).toString('utf8')))
    // The converter may exit before reading it all (a broken file).
    child.stdin.on('error', () => {})
    child.stdin.end(contents)
  })
}

/** The global attributes git reads when `core.attributesFile` is not overridden. */
async function readUserAttributes(): Promise<string> {
  const configured = await git(
    ['config', '--global', '--path', 'core.attributesFile'],
    Os.homedir(),
    'getAttributesFile',
    { successExitCodes: new Set([0, 1]) }
  ).then(r => r.stdout.trim())
  const xdg = process.env.XDG_CONFIG_HOME || Path.join(Os.homedir(), '.config')
  const file = configured || Path.join(xdg, 'git', 'attributes')
  return readFile(file, 'utf8').catch(() => '')
}

let attributesFile: Promise<string> | null = null

/** Ours first, then the user's (later lines win); a repo's own still wins over both. */
function getAttributesFile() {
  attributesFile ??= (async () => {
    const file = Path.join(Os.tmpdir(), 'github-desktop-fork-attributes')
    const ours = Object.entries(converters).map(
      ([ext, format]) => `*${ext} diff=fork-${format}`
    )
    await writeFile(file, [...ours, await readUserAttributes()].join('\n'))
    return file
  })()
  return attributesFile
}

/**
 * `-c` options that make `git diff` show converted files as text, using the
 * converters in static/textconv run by the app's own executable as Node.
 */
export async function getTextconvArgs(): Promise<ReadonlyArray<string>> {
  const exe = slash(process.execPath)
  const args = ['-c', `core.attributesFile=${slash(await getAttributesFile())}`]
  const path = slash(script())
  for (const format of new Set(Object.values(converters))) {
    const command = `ELECTRON_RUN_AS_NODE=1 '${exe}' '${path}' ${format}`
    args.push('-c', `diff.fork-${format}.textconv=${command}`)
  }
  return args
}
