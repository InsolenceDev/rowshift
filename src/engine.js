/*
 * Adapted from Simon Willison's csv-diff (Apache-2.0).
 * https://github.com/simonw/csv-diff/blob/26903b74eefcd65be761810f51b0e55c033bde66/csv_diff/__init__.py
 * Rowshift ports keyed comparison to JavaScript, indexes array rows, validates
 * the input, suggests keys and handles empty snapshots and column reordering.
 */
import Papa from 'papaparse'

// An incomplete row can defeat whole-file detection, turning a broken TSV into
// a valid-looking single column. Start with separators outside quoted headings.
function detectDelimiter(text) {
  const candidates = new Set()
  let quoted = false
  for (const char of text) {
    if (char === '"') quoted = !quoted
    if (quoted) continue
    if (char === '\r' || char === '\n') break
    if (char === ',' || char === '\t' || char === ';') candidates.add(char)
  }
  if (!candidates.size) return ','
  if (candidates.size === 1) return candidates.values().next().value

  // For headings containing more than one separator, favor consistent widths.
  const sample = Papa.parse(text.slice(0, 65536), {
    preview: 10, delimitersToGuess: [...candidates], skipEmptyLines: true,
  })
  return sample.meta.delimiter
}

// Papa Parse uses one line ending per file. Concatenating exports from different
// systems can otherwise merge records or leave a stray CR in the final column.
// Keep the common case allocation-free and preserve newlines inside quoted cells.
function normalizeLineEndings(text, delimiter) {
  if (!text.includes('\r') || !text.includes('\n') || !/\r(?!\n)|(?<!\r)\n/.test(text)) return text

  let quoted = false
  return text.replace(/"|\r\n?|\n/g, (token, offset) => {
    if (token === '"') {
      const prev = text[offset - 1]
      // A doubled quote flips twice, even at the start or end of a value.
      if (quoted || !offset || prev === delimiter || prev === '"' || prev === '\r' || prev === '\n') {
        quoted = !quoted
      }
      return token
    }
    return quoted ? token : '\n'
  })
}

function validateHeaders(headers) {
  const seen = new Set()
  for (const [index, name] of headers.entries()) {
    if (!name.trim()) throw new Error(`Blank header in column ${index + 1}. Give each column a name.`)
    if (seen.has(name)) throw new Error(`Duplicate header “${name}”. Give each column a unique name.`)
    seen.add(name)
  }
}

/** Parse a header and zero or more records without coercing any CSV values. */
export function parseTable(text) {
  const input = text.replace(/^\uFEFF?[\r\n]*/, '')
  const delimiter = detectDelimiter(input)
  const source = normalizeLineEndings(input, delimiter)
  let headers
  const rows = []
  let start = 0
  Papa.parse(source, {
    delimiter,
    step({ data, errors, meta }) {
      const record = headers ? rows.length + 2 : 1
      if (errors.length) throw new Error(`Record ${record} has invalid quotes. ${errors[0].message}.`)

      // Skip empty physical lines, keeping quoted empty fields and rows like ",,".
      const blank = data.length === 1 && data[0] === '' && source[start] !== '"'
      start = meta.cursor
      if (blank) return
      if (!headers) {
        validateHeaders(data)
        headers = data
      } else if (data.length !== headers.length) {
        const count = data.length === 1 ? '1 field' : `${data.length} fields`
        throw new Error(`Record ${record} has ${count}. Expected ${headers.length} from the header.`)
      } else {
        rows.push(data)
      }
    },
  })
  if (!headers) throw new Error('Include a header row with a name for each column.')
  return { headers, rows, delimiter }
}

function columnIndex(table) {
  return new Map(table.headers.map((name, index) => [name, index]))
}

function keyRank(name) {
  const label = name.trim().toLowerCase()
  if (label === 'id') return 0
  if (/^(sku|uuid|key)$/.test(label)) return 1
  if (/(^|[._ -])(id|sku|code|key)$/.test(label)) return 2
  return 3
}

function isUnique(rows, index) {
  const seen = new Set()
  for (const row of rows) {
    const value = row[index]
    if (!value.trim() || seen.has(value)) return false
    seen.add(value)
  }
  return true
}

/** Prefer conventional identifiers, then the first unique shared column. */
export function suggestKey(before, after) {
  const left = columnIndex(before)
  const right = columnIndex(after)
  const common = before.headers.filter(name => right.has(name))
  const fallback = common[0] ?? ''
  common.sort((a, b) => keyRank(a) - keyRank(b))
  return common.find(name =>
    isUnique(before.rows, left.get(name)) && isUnique(after.rows, right.get(name))
  ) ?? fallback
}

function indexRows(table, key, side) {
  const column = table.headers.indexOf(key)
  if (column < 0) throw new Error(`${side} has no “${key}” column. Select a shared key.`)
  const index = new Map()
  for (let i = 0; i < table.rows.length; i++) {
    const value = table.rows[i][column]
    if (!value.trim()) {
      throw new Error(`${side} has a blank “${key}” in record ${i + 2}. Fill it or choose a different key.`)
    }
    if (index.has(value)) {
      const first = index.get(value) + 2
      throw new Error(`${side} has a duplicate “${key}” in records ${first} and ${i + 2}. Choose a unique key.`)
    }
    index.set(value, i)
  }
  return index
}

// Object.fromEntries keeps "__proto__" and other special names as data.
function recordAt(table, index) {
  const row = table.rows[index]
  return Object.fromEntries(table.headers.map((name, i) => [name, row[i]]))
}

/** Compare only shared columns. New and removed columns are reported once. */
export function compareTables(before, after, key) {
  const previous = indexRows(before, key, 'Before')
  const current = indexRows(after, key, 'After')
  const left = columnIndex(before)
  const right = columnIndex(after)
  const shared = before.headers
    .filter(name => name !== key && right.has(name))
    .map(name => ({ name, from: left.get(name), to: right.get(name) }))
  const result = {
    key,
    columns_added: after.headers.filter(name => !left.has(name)),
    columns_removed: before.headers.filter(name => !right.has(name)),
    added: [],
    removed: [],
    changed: [],
    unchanged: 0,
  }

  for (const [id, index] of previous) {
    if (!current.has(id)) result.removed.push(recordAt(before, index))
  }
  for (const [id, index] of current) {
    const oldIndex = previous.get(id)
    if (oldIndex === undefined) {
      result.added.push(recordAt(after, index))
      continue
    }
    const oldRow = before.rows[oldIndex]
    const newRow = after.rows[index]
    let changes
    for (const { name, from, to } of shared) {
      if (oldRow[from] !== newRow[to]) {
        changes ??= []
        changes.push([name, [oldRow[from], newRow[to]]])
      }
    }
    if (changes) result.changed.push({ key: id, changes: Object.fromEntries(changes) })
    else result.unchanged++
  }
  return result
}
