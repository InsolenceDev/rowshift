import assert from 'node:assert/strict'
import { cpus } from 'node:os'
import { performance } from 'node:perf_hooks'
import { compareTables, parseTable, suggestKey } from '../src/engine.js'

const rows = 100_000
const warmups = 2
const samples = 7

// Every 20 records contain one replacement and two price edits.
function snapshot(after) {
  const lines = ['id,section,name,price,stock,status']
  for (let i = 0; i < rows; i++) {
    const replace = after && i % 20 === 0
    const edited = after && (i % 20 === 1 || i % 20 === 2)
    const id = replace ? i + rows : i
    const price = (id % 120) + (edited ? 3 : 0)
    const status = id % 3 ? 'ready' : 'ordered'
    lines.push(['P' + id, 'S' + id % 8, '"Item, ' + id + '"', price + '.50', id % 59, status].join(','))
  }
  return lines.join('\n')
}

// Exclude fixture generation, file I/O, worker messaging and rendering.
const left = snapshot(false)
const right = snapshot(true)
const times = []
for (let i = 0; i < warmups + samples; i++) {
  const start = performance.now()
  const before = parseTable(left)
  const after = parseTable(right)
  const parsed = performance.now()
  const key = suggestKey(before, after)
  const result = compareTables(before, after, key)
  const end = performance.now()
  assert.equal(key, 'id')
  assert.equal(result.added.length, 5000)
  assert.equal(result.removed.length, 5000)
  assert.equal(result.changed.length, 10000)
  assert.equal(result.unchanged, 85000)
  assert.deepEqual(result.changed[0], { key: 'P1', changes: { price: ['1.50', '4.50'] } })
  if (i >= warmups) times.push({ parse: parsed - start, compare: end - parsed, total: end - start })
}

console.log('Node', process.version, process.platform, process.arch, cpus()[0]?.model.trim())
console.log('Two snapshots of', rows, 'rows each,', Buffer.byteLength(left) + Buffer.byteLength(right), 'bytes combined')
console.log(warmups, 'warmups,', samples, 'measured runs. Compare includes key selection.')
for (const phase of ['parse', 'compare', 'total']) {
  const values = times.map(run => run[phase]).sort((a, b) => a - b)
  const median = values[Math.floor(values.length / 2)]
  console.log(phase, 'median', median.toFixed(1), 'ms, range', values[0].toFixed(1), 'to', values.at(-1).toFixed(1), 'ms')
}
