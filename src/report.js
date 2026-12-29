import Papa from 'papaparse'

// Keep a lightweight review index in the worker. Only one page crosses to the UI.
export function review(diff, before, after) {
  const label = before.headers.find(k => k !== diff.key && /^(product|item|name|title|description|label)$/i.test(k) && after.headers.includes(k))
  const index = new Map()
  for (const row of diff.changed) index.set(row.key, { kind: 'changed', id: row.key, cells: row.changes })
  for (const kind of ['added', 'removed']) {
    for (const row of diff[kind]) index.set(row[diff.key], { kind, id: row[diff.key], values: row })
  }
  const result = []
  for (const table of [after, before]) {
    const keyIndex = table.headers.indexOf(diff.key)
    const labelIndex = table.headers.indexOf(label)
    for (const row of table.rows) {
      const id = row[keyIndex]
      const entry = index.get(id)
      if (!entry) continue
      if (label) entry.label = row[labelIndex]
      result.push(entry)
      index.delete(id)
    }
  }
  return result
}

export function filterRows(entries, kind, query) {
  const needle = query.trim().toLowerCase()
  if (kind === 'all' && !needle) return entries
  const matches = s => s.toLowerCase().includes(needle)
  return entries.filter(entry => {
    if (kind !== 'all' && kind !== entry.kind) return false
    if (!needle || matches(entry.id) || matches(entry.label ?? '')) return true
    return Object.entries(entry.cells ?? entry.values).some(([name, value]) =>
      matches(name) || (Array.isArray(value) ? value.some(matches) : matches(value)))
  })
}

// Guard spreadsheet formula prefixes on every cell. JSON preserves exact strings.
export function exportCsv(entries) {
  const records = [['Change', 'Key', 'Column', 'Before', 'After']]
  for (const { kind, id, cells, values } of entries) {
    for (const [name, value] of Object.entries(cells ?? values)) {
      const [oldValue, newValue] = cells ? value : kind === 'added' ? ['', value] : [value, '']
      records.push([kind, id, name, oldValue, newValue])
    }
  }
  return Papa.unparse(records, { escapeFormulae: /^(?:[\t\r\n]|\s*[=+\-@＝＋－＠])/u })
}
