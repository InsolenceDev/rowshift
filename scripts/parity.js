// Receives the generated fixtures from parity.py on stdin.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { compareTables, parseTable } from '../src/engine.js'

const cases = JSON.parse(readFileSync(0, 'utf8'))
for (const [index, [left, right, expected]] of cases.entries()) {
  const actual = compareTables(parseTable(left), parseTable(right), 'id')
  actual.columns_added.sort()
  actual.columns_removed.sort()
  assert.deepEqual(actual, expected, 'Mismatch in fixture ' + (index + 1))
}
console.log(cases.length, 'generated comparisons matched csv-diff')
