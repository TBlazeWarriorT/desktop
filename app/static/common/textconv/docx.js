// git textconv for .docx (run with ELECTRON_RUN_AS_NODE): prints one paragraph
// per line, headings as `#`, so diffs show the document's text.
const { readFileSync } = require('fs')
const { inflateRawSync } = require('zlib')

function readEntry(zip, wanted) {
  const end = zip.lastIndexOf(Buffer.from([0x50, 0x4b, 5, 6]))
  if (end < 0) {
    return null
  }
  let count = zip.readUInt16LE(end + 10)
  let p = zip.readUInt32LE(end + 16)
  for (; count > 0; count--) {
    const method = zip.readUInt16LE(p + 10)
    const size = zip.readUInt32LE(p + 20)
    const nameLength = zip.readUInt16LE(p + 28)
    const skip = nameLength + zip.readUInt16LE(p + 30) + zip.readUInt16LE(p + 32)
    const local = zip.readUInt32LE(p + 42)
    const name = zip.toString('utf8', p + 46, p + 46 + nameLength)
    p += 46 + skip
    if (name === wanted) {
      const start =
        local + 30 + zip.readUInt16LE(local + 26) + zip.readUInt16LE(local + 28)
      const raw = zip.subarray(start, start + size)
      return (method === 8 ? inflateRawSync(raw) : raw).toString('utf8')
    }
  }
  return null
}

const entities = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" }
const decode = text =>
  text.replace(/&(#x[0-9a-f]+|#\d+|\w+);/gi, (all, e) =>
    e[0] !== '#'
      ? entities[e] ?? all
      : String.fromCodePoint(
          e[1] === 'x' || e[1] === 'X' ? parseInt(e.slice(2), 16) : +e.slice(1)
        )
  )

function paragraphText(xml) {
  let text = ''
  for (const [tag, body] of xml.matchAll(
    /<w:t(?:\s[^>]*)?>([^<]*)<\/w:t>|<w:(?:tab|br|cr)\b[^>]*\/>/g
  )) {
    text += body !== undefined ? decode(body) : tag.startsWith('<w:tab') ? '\t' : ' '
  }
  const heading = /<w:pStyle w:val="(?:Heading|Ttulo|Titulo)(\d)"/i.exec(xml)
  return heading && text ? '#'.repeat(+heading[1]) + ' ' + text : text
}

try {
  const xml = readEntry(readFileSync(process.argv[2]), 'word/document.xml')
  if (xml === null) {
    process.stdout.write('(not a Word document)\n')
  } else {
    const lines = [...xml.matchAll(/<w:p(?:\s[^>]*)?>[\s\S]*?<\/w:p>/g)].map(
      m => paragraphText(m[0])
    )
    process.stdout.write(lines.join('\n') + '\n')
  }
} catch (e) {
  process.stdout.write(`(could not read the document: ${e.message})\n`)
}
