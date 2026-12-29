import assert from 'node:assert/strict'
import { test } from 'node:test'
import { compareTables, parseTable, suggestKey } from '../src/engine.js'

const compare = (left, right, key = 'id') => compareTables(parseTable(left), parseTable(right), key)

// Fixtures adapted from Simon Willison's Apache-2.0 csv-diff README and tests
// at 26903b74eefcd65be761810f51b0e55c033bde66. Also check the browser additions.
const cats = 'id,name,age\n1,Cleo,4\n2,Pancakes,2'
const next = 'id,name,age\n1,Cleo,5\n3,Bailey,1'

test('matches the csv-diff README example, including string values', () => {
  assert.deepEqual(compare(cats, next), {
    key: 'id',
    added: [{ id: '3', name: 'Bailey', age: '1' }],
    removed: [{ id: '2', name: 'Pancakes', age: '2' }],
    changed: [{ key: '1', changes: { age: ['4', '5'] } }],
    columns_added: [],
    columns_removed: [],
    unchanged: 0,
  })
})

test('compares CSV and TSV like csv-diff, counting unchanged rows', () => {
  const result = compare(cats, 'id\tname\tage\n1\tCleo\t5\n2\tPancakes\t2')
  assert.deepEqual(result.changed, [{ key: '1', changes: { age: ['4', '5'] } }])
  assert.equal(result.unchanged, 1)
})

test('schema-only differences stay out of cell changes', () => {
  assert.deepEqual(compare(next, 'id,name,weight\n1,Cleo,48\n3,Bailey,20'), {
    key: 'id',
    added: [],
    removed: [],
    changed: [],
    columns_added: ['weight'],
    columns_removed: ['age'],
    unchanged: 2,
  })
})

test('handles a UTF-8 BOM, CRLF, quoted delimiters, embedded newlines and escaped quotes', () => {
  const result = parseTable('\uFEFFid;"full;name";notes\r\n001;"Kate, Kim";"First\r\n""Second"""\r\n')
  assert.deepEqual(result, {
    headers: ['id', 'full;name', 'notes'],
    rows: [['001', 'Kate, Kim', 'First\r\n"Second"']],
    delimiter: ';',
  })
})

test('ignores empty lines, retaining empty cells, leading zeros, spaces and Unicode', () => {
  const table = parseTable('\ncode\tprice\tcomment\n\n01\t1,25\t 山 \n\n1\t\t\n\n')
  assert.deepEqual(table, {
    headers: ['code', 'price', 'comment'],
    rows: [['01', '1,25', ' 山 '], ['1', '', '']],
    delimiter: '\t',
  })
})

test('honors three delimiters, single-column tables and header-only snapshots', () => {
  for (const delimiter of [',', ';', '\t']) {
    const table = parseTable(['id', 'part.number'].join(delimiter))
    assert.deepEqual(table, { headers: ['id', 'part.number'], rows: [], delimiter })
  }
  const result = compare('id\n007\n7', 'id\n\n7\n0007\n')
  assert.equal(result.unchanged, 1)
  assert.deepEqual(result.added, [{ id: '0007' }])
  assert.deepEqual(result.removed, [{ id: '007' }])
  assert.equal(compare('id,name', 'id,name\n').unchanged, 0)
  assert.deepEqual(compare('id,name', next).added, [
    { id: '1', name: 'Cleo', age: '5' },
    { id: '3', name: 'Bailey', age: '1' },
  ])
  assert.equal(compare(next, 'id,name').removed.length, 2)
})

test('fails loudly on empty inputs, missing and duplicate headers, or invalid quotes', () => {
  for (const input of ['', ' \r\n', '\uFEFF\n\n']) assert.throws(() => parseTable(input), /header/i)
  assert.throws(() => parseTable('id, ,name\n1,x,y'), /header.*2/i)
  assert.throws(() => parseTable('id,age,id\n1,2,3'), /duplicate.*id/i)
  assert.throws(() => parseTable('id,name\n1,"unfinished'), /quot/i)
  assert.throws(() => parseTable('id,name\n1,"first"broken"'), /quot/i)
})

test('catches ragged rows even when delimiter inference is ambiguous', () => {
  for (const delimiter of [',', ';', '\t']) {
    const header = ['id', 'name'].join(delimiter)
    assert.throws(() => parseTable(header + '\n1'), /record 2.*1.*2/i)
    assert.throws(() => parseTable(header + '\n' + ['2', 'a', 'b'].join(delimiter)), /record 2.*3.*2/i)
  }
})

test('rejects a missing key, blank values and duplicates without silent data loss', () => {
  assert.throws(() => compare(cats, 'name\nCleo'), /After.*id/i)
  assert.throws(() => compare('name\nCleo', cats), /Before.*id/i)
  assert.throws(() => compare(cats, 'id,age\n,7'), /After.*blank.*id.*record 2/i)
  assert.throws(() => compare('id,age\n  ,7', cats), /Before.*blank.*id.*record 2/i)
  assert.throws(() => compare(cats, 'id,age\n1,4\n2,3\n1,7'), /After.*duplicate.*id.*2.*4/i)
  assert.throws(() => compare('id,age\n1,1\n1,2', cats), /Before.*duplicate.*id.*2.*3/i)
})

test('distinguishes a quoted empty field from an empty physical line', () => {
  assert.deepEqual(parseTable('id\n\n""\n').rows, [['']])
  assert.throws(() => compare('id\n1', 'id\n""'), /After.*blank.*id.*record 2/i)
  assert.throws(() => parseTable('""\n1\n2'), /header.*1/i)
})

test('compares values with embedded delimiters and newlines by logical record', () => {
  const left = 'id,name\r\n"ab,1","Q1\r\nQ2"\r\ncd,C'
  const right = 'name;id\n"Q1\r\nQ3";ab,1\nC;cd'
  const result = compare(left, right)
  assert.deepEqual(result.changed, [{ key: 'ab,1', changes: { name: ['Q1\r\nQ2', 'Q1\r\nQ3'] } }])
  assert.equal(result.unchanged, 1)
  assert.throws(() => parseTable(left + '\r\nx'), /Record 4 has 1 field\./)
})

test('keeps exact keys and cells, independent of row and column order', () => {
  const before = 'id,part.number,price,discontinued\n1,A,1.00,no\n01,B,2,no\n 1,C,3,yes'
  const after = 'price,id,part.number,city\n3, 1,C,Lima\n2,01,B,Oslo\n1,1,a ,Oslo'
  const result = compare(before, after)
  assert.deepEqual(result.columns_added, ['city'])
  assert.deepEqual(result.columns_removed, ['discontinued'])
  assert.deepEqual(result.changed, [{ key: '1', changes: { 'part.number': ['A', 'a '], price: ['1.00', '1'] } }])
  assert.equal(result.unchanged, 2)
})

test('keeps source order for additions, removals and changed keys', () => {
  const before = 'id,value\n8,a\n9,b\n7,c\n3,d'
  const after = 'id,value\n20,e\n7,f\n1,g\n8,h'
  const result = compare(before, after)
  assert.deepEqual(result.removed.map(row => row.id), ['9', '3'])
  assert.deepEqual(result.added.map(row => row.id), ['20', '1'])
  assert.deepEqual(result.changed.map(row => row.key), ['7', '8'])
})

test('records and changes treat prototype names as ordinary own data properties', () => {
  const before = 'key,__proto__,constructor,toString\n__proto__,x,y,z\na,r,s,t'
  const after = 'key,__proto__,constructor,toString\n__proto__,X,Y,Z\nb,u,v,w'
  const result = compare(before, after, 'key')
  assert.deepEqual(result.added, [{ key: 'b', ['__proto__']: 'u', constructor: 'v', toString: 'w' }])
  assert.deepEqual(result.removed, [{ key: 'a', ['__proto__']: 'r', constructor: 's', toString: 't' }])
  assert.deepEqual(result.changed, [{
    key: '__proto__',
    changes: { ['__proto__']: ['x', 'X'], constructor: ['y', 'Y'], toString: ['z', 'Z'] },
  }])
  assert.deepEqual(JSON.parse(JSON.stringify(result)), result)
  assert.equal(compare('__proto__,x\na,b', '__proto__,x\na,c', '__proto__').changed[0].key, 'a')
})

test('suggests a unique common key, falling back predictably when none is viable', () => {
  const a = parseTable('name,SKU,ID\nA,a,1\nB,b,2')
  assert.equal(suggestKey(a, a), 'ID')
  assert.equal(suggestKey(a, parseTable('ID,name,SKU\n1,C,c\n1,D,d')), 'SKU')
  assert.equal(suggestKey(a, parseTable('ID,name,SKU\n ,C,c\n2,D,c')), 'name')
  assert.equal(suggestKey(a, parseTable('SKU,name\na,D\na,D')), 'name')
  assert.equal(suggestKey(a, parseTable('code,price')), '')
  assert.equal(suggestKey(a, parseTable('SKU,name,ID')), 'ID')
  assert.equal(suggestKey(parseTable('name,order_id'), parseTable('order_id,name')), 'order_id')
})

test('normalizes mixed record endings while preserving quoted line breaks and escaped quotes', () => {
  const mixed = 'id,name\r\n1,A\n2,"B\rC"\r3,"D""E\r\nF"\n4,""\r\n5,"""Q""\nZ"\r'
  const same = 'id,name\n1,A\n2,"B\rC"\n3,"D""E\r\nF"\n4,""\n5,"""Q""\nZ"'
  assert.deepEqual(parseTable(mixed), parseTable(same))
  assert.equal(compare(mixed, same).unchanged, 5)
  assert.equal(compare(same, mixed.replace('E\r\nF', 'E\nF')).changed.length, 1)
  assert.equal(compare('id\n1\r\n2\n3', 'id\r\n1\r\n2\r\n3').unchanged, 3)
  assert.deepEqual(parseTable('id,item\r\n1,"""Q""\r\nZ"\n2,"a""b\rc"').rows, [
    ['1', '"Q"\r\nZ'],
    ['2', 'a"b\rc'],
  ])
})

test('recognizes a separator next to punctuation in an unquoted heading', () => {
  assert.deepEqual(parseTable('id;name, middle\n1;A\n2;B'), {
    headers: ['id', 'name, middle'],
    rows: [['1', 'A'], ['2', 'B']],
    delimiter: ';',
  })
})
