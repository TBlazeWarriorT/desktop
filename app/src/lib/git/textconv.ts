import * as Path from 'path'
import * as Os from 'os'
import { readFile, writeFile } from 'fs/promises'
import { git } from './core'

/** Files whose diff is text converted by the app, so it has no line selection. */
const converters: Record<string, string> = { '.docx': 'docx.js' }

export const isConvertedDiff = (path: string) =>
  Path.extname(path).toLowerCase() in converters

const slash = (p: string) => p.replace(/\\/g, '/')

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
    const ours = Object.keys(converters).map(
      ext => `*${ext} diff=fork-${ext.slice(1)}`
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
  for (const [ext, script] of Object.entries(converters)) {
    const path = slash(Path.join(__dirname, 'static', 'textconv', script))
    const driver = `fork-${ext.slice(1)}`
    const command = `ELECTRON_RUN_AS_NODE=1 '${exe}' '${path}'`
    args.push('-c', `diff.${driver}.textconv=${command}`)
  }
  return args
}
