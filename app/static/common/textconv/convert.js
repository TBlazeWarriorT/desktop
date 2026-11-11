// git textconv run with ELECTRON_RUN_AS_NODE: `convert.js <format> <file or ->` prints
// a document's text (or an archive's entries) so diffs are readable.
const { readFileSync } = require('fs')
const { crc32, gunzipSync, inflateRawSync } = require('zlib')

/** The entries of a zip (no ZIP64), each read on demand. */
function readZip(zip) {
  const end = zip.lastIndexOf(Buffer.from([0x50, 0x4b, 5, 6]))
  if (end < 0) {
    throw new Error('not a zip file')
  }
  const entries = new Map()
  let p = zip.readUInt32LE(end + 16)
  for (let n = zip.readUInt16LE(end + 10); n > 0; n--) {
    const method = zip.readUInt16LE(p + 10)
    const crc = zip.readUInt32LE(p + 16)
    const packed = zip.readUInt32LE(p + 20)
    const size = zip.readUInt32LE(p + 24)
    const nameLength = zip.readUInt16LE(p + 28)
    const local = zip.readUInt32LE(p + 42)
    const name = zip.toString('utf8', p + 46, p + 46 + nameLength)
    p += 46 + nameLength + zip.readUInt16LE(p + 30) + zip.readUInt16LE(p + 32)
    const read = () => {
      const start =
        local + 30 + zip.readUInt16LE(local + 26) + zip.readUInt16LE(local + 28)
      const raw = zip.subarray(start, start + packed)
      return (method === 8 ? inflateRawSync(raw) : raw).toString('utf8')
    }
    entries.set(name, { name, crc, size, read })
  }
  return entries
}

const text = (entries, name) => entries.get(name)?.read() ?? ''

const entities = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' }
const decode = s =>
  s.replace(/&(#x[0-9a-f]+|#\d+|\w+);/gi, (all, e) =>
    e[0] !== '#'
      ? entities[e] ?? all
      : String.fromCodePoint(
          /x/i.test(e[1]) ? parseInt(e.slice(2), 16) : +e.slice(1)
        )
  )

/** Every `<tag ...>...</tag>` in xml, as [whole, attributes, body]. */
const elements = (xml, tag) =>
  [...xml.matchAll(new RegExp(`<${tag}(\\s[^>]*)?>([\\s\\S]*?)</${tag}>`, 'g'))]

const attr = (attributes, name) =>
  new RegExp(`\\b${name}="([^"]*)"`).exec(attributes ?? '')?.[1]

/** The text runs (`<x:t>`) of an OOXML paragraph, with tabs and breaks. */
function runs(xml, ns = '') {
  let out = ''
  const re = new RegExp(
    `<${ns}t(?:\\s[^>]*)?>([^<]*)</${ns}t>|<${ns}(tab|br|cr)\\b[^>]*/>`,
    'g'
  )
  for (const [, body, empty] of xml.matchAll(re)) {
    out += body !== undefined ? decode(body) : empty === 'tab' ? '\t' : ' '
  }
  return out
}

function docx(zip) {
  return elements(text(zip, 'word/document.xml'), 'w:p').map(([p]) => {
    const line = runs(p, 'w:')
    const level = /<w:pStyle w:val="(?:Heading|T[ií]?tulo)(\d)"/i.exec(p)
    return level && line ? '#'.repeat(+level[1]) + ' ' + line : line
  })
}

/** Workbook parts in order: [name, path in the zip]. */
function sheets(zip, workbook, rels, folder) {
  const targets = new Map(
    [...text(zip, rels).matchAll(/<Relationship\s[^>]*>/g)].map(([r]) => [
      attr(r, 'Id'),
      attr(r, 'Target'),
    ])
  )
  return [...text(zip, workbook).matchAll(/<sheet\s[^>]*>/g)].map(([s]) => {
    const target = targets.get(attr(s, 'r:id')) ?? ''
    const path = target.startsWith('/') ? target.slice(1) : folder + target
    return [decode(attr(s, 'name') ?? ''), path]
  })
}

function xlsx(zip) {
  const shared = elements(text(zip, 'xl/sharedStrings.xml'), 'si').map(([si]) =>
    runs(si)
  )
  const lines = []
  const parts = sheets(
    zip,
    'xl/workbook.xml',
    'xl/_rels/workbook.xml.rels',
    'xl/'
  )
  for (const [name, path] of parts) {
    lines.push(`## ${name}`)
    for (const [, attributes, body] of elements(text(zip, path), 'c')) {
      const type = attr(attributes, 't')
      const raw = /<v>([^<]*)<\/v>/.exec(body)?.[1]
      const formula = /<f(?:\s[^>]*)?>([^<]*)<\/f>/.exec(body)?.[1]
      const value =
        type === 's'
          ? shared[+raw] ?? ''
          : type === 'inlineStr'
          ? runs(body)
          : type === 'b'
          ? raw === '1'
            ? 'TRUE'
            : 'FALSE'
          : decode(raw ?? '')
      if (value !== '' || formula) {
        const f = formula ? `=${decode(formula)}` : ''
        const shown = value !== '' && f ? `${value} (${f})` : value || f
        lines.push(`${attr(attributes, 'r')}: ${shown}`)
      }
    }
  }
  return lines
}

function pptx(zip) {
  const slides = [...zip.keys()]
    .map(name => /^ppt\/slides\/slide(\d+)\.xml$/.exec(name))
    .filter(Boolean)
    .sort((a, b) => a[1] - b[1])
  const lines = []
  for (const [path, n] of slides) {
    lines.push(`## Slide ${n}`)
    for (const [p] of elements(text(zip, path), 'a:p')) {
      const line = runs(p, 'a:')
      if (line !== '') {
        lines.push(line)
      }
    }
  }
  return lines
}

/** OpenDocument paragraph text: spaces (`text:s`), tabs and breaks included. */
function odfText(xml) {
  return decode(
    xml
      .replace(/<text:s(?:\s[^>]*?text:c="(\d+)")?[^>]*\/>/g, (_, c) =>
        ' '.repeat(+(c ?? 1))
      )
      .replace(/<text:tab\b[^>]*\/>/g, '\t')
      .replace(/<text:line-break\b[^>]*\/>/g, ' ')
      .replace(/<[^>]+>/g, '')
  )
}

function odf(zip) {
  const body = text(zip, 'content.xml')
  const kind = text(zip, 'mimetype')
  const lines = []
  // Spreadsheets: one line per row, cells split by tabs.
  const tables = kind.endsWith('spreadsheet') ? elements(body, 'table:table') : []
  for (const [, attributes, table] of tables) {
    lines.push(`## ${decode(attr(attributes, 'table:name') ?? '')}`)
    for (const [, , row] of elements(table, 'table:table-row')) {
      const cells = elements(row, 'table:table-cell').map(([, , c]) =>
        elements(c, 'text:p')
          .map(([, , p]) => odfText(p))
          .join(' ')
      )
      const line = cells.join('\t').trimEnd()
      if (line !== '') {
        lines.push(line)
      }
    }
  }
  if (tables.length > 0) {
    return lines
  }
  // Presentations: a heading per page; text documents: one block.
  const pages = elements(body, 'draw:page')
  const blocks = pages.length > 0 ? pages : [[body, '', body]]
  for (const [, attributes, page] of blocks) {
    if (pages.length > 0) {
      lines.push(`## ${decode(attr(attributes, 'draw:name') ?? '')}`)
    }
    for (const [whole, , a, p] of page.matchAll(
      /<text:(p|h)(\s[^>]*)?>([\s\S]*?)<\/text:\1>/g
    )) {
      const level = whole.startsWith('<text:h') && attr(a, 'text:outline-level')
      const line = odfText(p)
      lines.push(level && line ? '#'.repeat(+level) + ' ' + line : line)
    }
  }
  return lines
}

function epub(zip) {
  const container = text(zip, 'META-INF/container.xml')
  const opfPath = attr(/<rootfile\s[^>]*>/.exec(container)?.[0], 'full-path')
  const opf = text(zip, opfPath ?? '')
  const folder = (opfPath ?? '').replace(/[^/]*$/, '')
  const items = new Map(
    [...opf.matchAll(/<item\s[^>]*>/g)].map(([i]) => [
      attr(i, 'id'),
      attr(i, 'href'),
    ])
  )
  const lines = []
  for (const [ref] of opf.matchAll(/<itemref\s[^>]*>/g)) {
    const html = text(zip, folder + decodeURI(items.get(attr(ref, 'idref')) ?? ''))
    const content = html
      .replace(/<(script|style|head)[\s\S]*?<\/\1>/gi, '')
      .replace(/<h([1-6])[^>]*>/gi, (_, l) => '\n' + '#'.repeat(+l) + ' ')
      .replace(/<\/?(p|div|li|tr|br|h[1-6]|blockquote|section)\b[^>]*>/gi, '\n')
      .replace(/<[^>]+>/g, '')
    for (const line of decode(content).split('\n')) {
      const trimmed = line.replace(/\s+/g, ' ').trim()
      if (trimmed !== '') {
        lines.push(trimmed)
      }
    }
  }
  return lines
}

/** An archive as its files, sorted, with size and CRC to catch content changes. */
function archive(zip) {
  return [...zip.values()]
    .filter(e => !e.name.endsWith('/'))
    .sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0))
    .map(e => entryLine(e.name, e.size, e.crc))
}

const entryLine = (name, size, crc) =>
  `${name}  ${size} bytes  crc ${crc.toString(16).padStart(8, '0')}`

/** A tar's files (ustar, GNU long names and pax paths), sorted like `archive`. */
function tar(buffer) {
  const lines = []
  let longName = null
  for (let p = 0; p + 512 <= buffer.length; ) {
    const header = buffer.subarray(p, p + 512)
    if (header.every(b => b === 0)) {
      break
    }
    const field = (at, length) =>
      header.toString('utf8', at, at + length).replace(/\0.*$/s, '')
    const size = parseInt(field(124, 12).trim() || '0', 8)
    const type = field(156, 1)
    const data = buffer.subarray(p + 512, p + 512 + size)
    p += 512 + Math.ceil(size / 512) * 512
    if (type === 'L') {
      longName = data.toString('utf8').replace(/\0.*$/s, '')
      continue
    } else if (type === 'x') {
      longName = /(?:^|\n)\d+ path=([^\n]*)/.exec(data.toString('utf8'))?.[1]
      continue
    }
    const prefix = field(257, 6).startsWith('ustar') ? field(345, 155) : ''
    const name = longName ?? (prefix ? `${prefix}/` : '') + field(0, 100)
    longName = null
    if (type === '0' || type === '' || type === '7') {
      lines.push(entryLine(name, size, crc32(data)))
    }
  }
  return lines.sort()
}

/** A .gz: the tar or text inside it, else the compressed file's name, size and CRC. */
function gzip(buffer) {
  const data = gunzipSync(buffer)
  if (data.toString('latin1', 257, 262) === 'ustar') {
    return tar(data)
  }
  // Same rule git uses for binary: a NUL in the first 8000 bytes.
  if (!data.subarray(0, 8000).includes(0)) {
    return data.toString('utf8').replace(/\r?\n$/, '').split(/\r?\n/)
  }
  // FNAME (flag 8) holds the original name, after any FEXTRA field.
  let name = '(compressed file)'
  if (buffer[3] & 8) {
    const at = 10 + (buffer[3] & 4 ? 2 + buffer.readUInt16LE(10) : 0)
    const end = buffer.indexOf(0, at)
    name = buffer.toString('latin1', at, end)
  }
  return [entryLine(name, data.length, crc32(data))]
}

const zipped = convert => buffer => convert(readZip(buffer))
const formats = {
  docx: zipped(docx),
  xlsx: zipped(xlsx),
  pptx: zipped(pptx),
  odf: zipped(odf),
  epub: zipped(epub),
  archive: zipped(archive),
  tar,
  gzip,
}

const [format, file] = process.argv.slice(2)
try {
  const lines = formats[format](readFileSync(file === '-' ? 0 : file))
  process.stdout.write(lines.join('\n') + '\n')
} catch (e) {
  process.stdout.write(`(could not read the file: ${e.message})\n`)
}
