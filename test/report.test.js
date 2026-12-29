import assert from 'node:assert/strict'
import { test } from 'node:test'
import Papa from 'papaparse'
import { compareTables, parseTable } from '../src/engine.js'
import { review, filterRows, exportCsv } from '../src/report.js'

const before = parseTable('id,name,price\n1,Bag,9\n2,Pen,3\n3,Book,5\n4,Flask,10')
const after = parseTable('price,name,id\n2,Tape,5\n5,Book,3\n11,Bag,1\n13,Bottle,4')
const diff = compareTables(before, after, 'id')
const entries = review(diff, before, after)

test('review follows new file order, then removals, and omits unchanged rows', () => {
  assert.deepEqual(entries.map(row => [row.kind, row.id, row.label]), [
    ['added', '5', 'Tape'],
    ['changed', '1', 'Bag'],
    ['changed', '4', 'Bottle'],
    ['removed', '2', 'Pen'],
  ])
  assert.deepEqual(entries[1].cells, { price: ['9', '11'] })
  assert.deepEqual(entries[3].values, { id: '2', name: 'Pen', price: '3' })
})

test('filters intersect kind and search across keys, labels, columns, old and new values', () => {
  const ids = (kind, query) => filterRows(entries, kind, query).map(row => row.id)
  assert.deepEqual(ids('all', '  '), ['5', '1', '4', '2'])
  assert.deepEqual(ids('changed', ' baG '), ['1'])
  assert.deepEqual(ids('changed', '4'), ['4'])
  assert.deepEqual(ids('all', 'flask'), ['4'])
  assert.deepEqual(ids('all', '13'), ['4'])
  assert.deepEqual(ids('changed', 'price'), ['1', '4'])
  assert.deepEqual(ids('removed', 'Pen'), ['2'])
  assert.deepEqual(ids('added', 'Pen'), [])
})

const decode = rows => Papa.parse(exportCsv(rows), { delimiter: ',' }).data
const header = ['Change', 'Key', 'Column', 'Before', 'After']

test('CSV contains only the chosen rows, one record per changed or inserted/deleted cell', () => {
  assert.deepEqual(decode([]), [header])
  assert.deepEqual(decode(filterRows(entries, 'changed', 'flask')), [
    header,
    ['changed', '4', 'name', 'Flask', 'Bottle'],
    ['changed', '4', 'price', '10', '13'],
  ])
  assert.deepEqual(decode([entries[0], entries[3]]), [
    header,
    ['added', '5', 'price', '', '2'],
    ['added', '5', 'name', '', 'Tape'],
    ['added', '5', 'id', '', '5'],
    ['removed', '2', 'id', '2', ''],
    ['removed', '2', 'name', 'Pen', ''],
    ['removed', '2', 'price', '3', ''],
  ])
})

test('spreadsheet guards apply to keys, headers and values without mutating raw data', () => {
  const rows = [{ kind: 'changed', id: '=1+1', cells: {
    '+tax': [' -1', '@ref'],
    'mixed, "quotes"': ['\t12', 'line 1\nline 2'],
    'code': ['001', '＝42'],
  } }]
  const raw = JSON.stringify(rows)
  assert.deepEqual(decode(rows), [
    header,
    ['changed', "'=1+1", "'+tax", "' -1", "'@ref"],
    ['changed', "'=1+1", 'mixed, "quotes"', "'\t12", 'line 1\nline 2'],
    ['changed', "'=1+1", 'code', '001', "'＝42"],
  ])
  assert.equal(JSON.stringify(rows), raw)
})
