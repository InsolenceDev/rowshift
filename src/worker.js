import { parseTable, suggestKey, compareTables } from './engine.js'
import { review, filterRows, exportCsv } from './report.js'

const names = ['Before', 'After']
const pageSize = 50
let before, after, diff, entries, filtered, previousFilter

async function read(file, side) {
  try {
    const buffer = await file.arrayBuffer()
    const source = new TextDecoder('utf-8', { fatal: true }).decode(buffer)
    if (source.includes('\0')) throw new Error('Use a UTF-8 text file.')
    return parseTable(source)
  } catch (error) {
    const reason = error instanceof TypeError ? 'Save the file as UTF-8 and try again.' : error.message
    throw new Error(names[side] + ' file — ' + reason)
  }
}

self.onmessage = async ({ data: msg }) => {
  const { type, ticket } = msg
  const send = (event, fields) => self.postMessage({ type: event, ticket, ...fields })
  try {
    if (type === 'load') {
      const tables = await Promise.all(msg.files.map(read))
      before = tables[0]
      after = tables[1]
      const names = new Set(after.headers)
      const keys = before.headers.filter(h => names.has(h))
      send('loaded', { sizes: tables.map(t => t.rows.length), keys, key: suggestKey(before, after) })
      return
    }
    if (type === 'compare') {
      diff = compareTables(before, after, msg.key)
      entries = review(diff, before, after)
      filtered = entries
      previousFilter = undefined
      send('summary', {
        counts: {
          all: entries.length, changed: diff.changed.length,
          added: diff.added.length, removed: diff.removed.length,
          unchanged: diff.unchanged,
        },
        added: diff.columns_added, removed: diff.columns_removed,
      })
      return
    }
    if (type === 'page') {
      const filter = JSON.stringify([msg.kind, msg.query])
      if (filter !== previousFilter) filtered = filterRows(entries, msg.kind, msg.query)
      previousFilter = filter
      const start = msg.page * pageSize
      send('rows', { rows: filtered.slice(start, start + pageSize), total: filtered.length, start })
      return
    }
    if (type === 'export') {
      const json = msg.format === 'json'
      const body = json ? JSON.stringify(diff, null, 2) : '\uFEFF' + exportCsv(filtered)
      const blob = new Blob([body], { type: json ? 'application/json' : 'text/csv;charset=utf-8' })
      send('download', { blob, format: msg.format })
    }
  } catch (error) {
    send('error', { message: error.message })
  }
}
