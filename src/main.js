import './style.css'
import {
  createElement, LockKeyhole, CircleHelp, CodeXml, Plus, Minus, Pencil,
  Upload, FileSpreadsheet, ArrowLeftRight, KeyRound, ChevronDown, RotateCcw,
  Search, Download, FileJson, ChevronLeft, ChevronRight, X, ArrowRight,
} from 'lucide'
import { sampleFiles } from './sample.js'

const $ = selector => document.querySelector(selector)
const $$ = selector => [...document.querySelectorAll(selector)]
const icons = {
  help: CircleHelp, lock: LockKeyhole, code: CodeXml, plus: Plus, minus: Minus,
  sheet: FileSpreadsheet, upload: Upload, swap: ArrowLeftRight, key: KeyRound,
  down: ChevronDown, restore: RotateCcw, search: Search, download: Download,
  json: FileJson, edit: Pencil, left: ChevronLeft, right: ChevronRight, close: X,
}
function icon(shape) {
  const node = createElement(shape)
  node.setAttribute('aria-hidden', 'true')
  return node
}
for (const el of $$('[data-icon]')) el.replaceWith(icon(icons[el.dataset.icon]))

const slots = $$('.slot')
const picker = $('input[type=file]')
const key = $('#key')
const query = $('#query')
const filters = $$('#filters button')
const count = n => n.toLocaleString('en-US')
const rowsText = n => count(n) + (n === 1 ? ' row' : ' rows')
const kindLabel = { added: 'Added', removed: 'Removed', changed: 'Changed' }
const glyph = { added: Plus, removed: Minus, changed: Pencil }
const menu = $('#options')
let files, example, side, worker, ticket = 0, page, kind, counts, timer

function node(tag, text, className) {
  const item = document.createElement(tag)
  if (text != null) item.textContent = text
  if (className) item.className = className
  return item
}
function note(message = '', error = false) {
  const output = $('#message')
  output.classList.toggle('error', error)
  output.hidden = !message
  output.textContent = message
}
function request(type, data = {}) {
  worker.postMessage({ type, ...data, ticket: ++ticket })
}
function load(pair, demo = false, preferredKey = '') {
  clearTimeout(timer)
  worker?.terminate()
  ticket++
  files = pair
  example = demo
  $('#sample').hidden = !demo
  $('#restore').hidden = demo
  $('#swap').disabled = !files.some(Boolean)
  $('#results').hidden = true
  $('tbody').replaceChildren()
  $('#fields').replaceChildren()
  $('#detailTitle').textContent = ''
  $('#detailInfo').textContent = ''
  $('#keyheading').textContent = 'Key'
  $('#schema').textContent = ''
  query.value = ''
  key.replaceChildren(new Option('Choose files', ''))
  key.disabled = true
  slots.forEach((slot, i) => {
    const file = files[i]
    slot.classList.toggle('blank', !file)
    slot.querySelector('strong').textContent = file?.name || 'Choose or drop a file'
    slot.querySelector('.size').textContent = file ? '' : 'CSV or TSV'
    slot.title = file ? 'Replace ' + file.name : 'Choose a file'
  })
  if (!files.every(Boolean)) {
    note(files.some(Boolean) ? 'Choose the second file to compare snapshots.' :
      'Use two files with a shared ID column. You can also drop both files here in order.')
    return
  }
  worker = new Worker(new URL('./worker.js', import.meta.url), { type: 'module' })
  worker.onerror = () => note('The comparison stopped. Try smaller files or reload the page.', true)
  worker.onmessage = ({ data }) => {
    if (data.type === 'download') return download(data)
    if (data.ticket !== ticket) return
    switch (data.type) {
      case 'loaded':
        slots.forEach((slot, i) => { slot.querySelector('.size').textContent = rowsText(data.sizes[i]) })
        if (!data.keys.length) {
          key.replaceChildren(new Option('No match', ''))
          return note('No shared column. Check that both files use the same header spelling and case.', true)
        }
        key.replaceChildren(...data.keys.map(name => new Option(name, name)))
        key.value = data.keys.includes(preferredKey) ? preferredKey : data.key
        key.disabled = false
        compare()
        break
      case 'summary':
        summary(data)
        break
      case 'rows':
        render(data)
        break
      case 'error':
        note(data.message, true)
    }
  }
  note('Reading files…')
  request('load', { files })
}

function compare() {
  clearTimeout(timer)
  $('#results').hidden = true
  note('Comparing rows…')
  request('compare', { key: key.value })
}

function choose(i, file) {
  const pair = example ? [null, null] : [...files]
  pair[i] = file
  load(pair)
}

slots.forEach((slot, i) => {
  slot.onclick = () => {
    side = i
    picker.value = ''
    picker.click()
  }
  slot.ondragover = event => {
    event.preventDefault()
    slot.classList.add('over')
  }
  slot.ondragleave = () => slot.classList.remove('over')
  slot.ondrop = event => {
    slot.classList.remove('over')
    const incoming = event.dataTransfer.files
    if (incoming.length === 1) choose(i, incoming[0])
  }
})
document.ondragover = event => event.preventDefault()
document.ondrop = event => {
  event.preventDefault()
  const pair = [...event.dataTransfer.files]
  if (pair.length === 2) load(pair)
  if (pair.length > 2) note('Drop exactly two files or place one on each side.', true)
}
picker.onchange = () => {
  if (picker.files.length) choose(side, picker.files[0])
  picker.value = ''
}
$('#swap').onclick = () => load([...files].reverse(), example, key.value)
$('#reset').onclick = () => { load([null, null]); slots[0].focus() }
$('#restore').onclick = () => load(sampleFiles(), true)
$('#explain').onclick = () => $('#help').showModal()
key.onchange = compare

function summary(data) {
  counts = data.counts
  note()
  $('#title').textContent = count(counts.all) + (counts.all === 1 ? ' change' : ' changes')
  $('#same').textContent = count(counts.unchanged) + ' unchanged'
  $('#keyheading').textContent = key.value
  const schema = $('#schema')
  schema.replaceChildren()
  schema.hidden = !data.added.length && !data.removed.length
  for (const type of ['added', 'removed']) {
    if (data[type].length) schema.append(node('p', kindLabel[type] + ' columns — ' + data[type].join(', ')))
  }
  for (const button of filters) button.querySelector('span').textContent = count(counts[button.dataset.kind])
  $$('.breakdown span').forEach((part, i) => {
    const size = counts[['changed', 'added', 'removed'][i]]
    part.style.flexGrow = size
    part.hidden = !size
  })
  query.value = ''
  kind = 'all'
  showPage(0)
}
function showPage(number) {
  clearTimeout(timer)
  timer = undefined
  page = number
  $('#prev').disabled = $('#next').disabled = true
  filters.forEach(button => button.setAttribute('aria-pressed', button.dataset.kind === kind))
  request('page', { kind, query: query.value, page })
}
for (const button of filters) button.onclick = () => { kind = button.dataset.kind; showPage(0) }
query.oninput = () => {
  clearTimeout(timer)
  // Ignore results from the previous query until the new first page arrives.
  ticket++
  $('#prev').disabled = $('#next').disabled = true
  timer = setTimeout(() => showPage(0), 120)
}
for (const name of ['prev', 'next']) {
  $('#' + name).onclick = () => {
    showPage(page + (name === 'next' ? 1 : -1))
    $('.toolbar').scrollIntoView({ block: 'start' })
  }
}

function openDetails(entry) {
  $('#detailTitle').textContent = key.value + ' · ' + entry.id
  $('#detailInfo').textContent = kindLabel[entry.kind] + (entry.label ? ' · ' + entry.label : '')
  const panel = $('#fields')
  panel.replaceChildren()
  for (const [field, value] of Object.entries(entry.cells ?? entry.values)) {
    const group = node('div')
    group.append(node('strong', field))
    if (entry.cells) {
      group.append(node('span', 'Before'), node('pre', value[0] || '(empty)'),
        node('span', 'After'), node('pre', value[1] || '(empty)'))
    } else {
      group.append(node('pre', value || '(empty)'))
    }
    panel.append(group)
  }
  $('#detail').showModal()
}

function createRow(entry) {
  const { kind, id, cells, values, label } = entry
  const tr = node('tr')
  const badge = node('span', kindLabel[kind], 'badge ' + kind)
  badge.prepend(icon(glyph[kind]))
  const status = node('td')
  status.append(badge)
  const identifier = node('td')
  identifier.append(node('b', id))
  if (label) identifier.append(node('small', label))
  const field = node('td')
  const before = node('td')
  const after = node('td')
  if (cells) {
    const changed = Object.entries(cells)
    const [name, [a, b]] = changed[0]
    field.append(node('span', name))
    if (changed.length > 1) field.append(node('small', '+' + (changed.length - 1) + ' more'))
    before.append(node('span', a || '(empty)', 'old'))
    after.append(node('span', b || '(empty)', 'new'))
    after.prepend(icon(ArrowRight))
  } else {
    field.textContent = 'Entire row'
    const info = Object.keys(values).length + (Object.keys(values).length === 1 ? ' field' : ' fields')
    before.textContent = kind === 'removed' ? info : '—'
    after.textContent = kind === 'added' ? info : '—'
  }
  const view = node('button')
  view.append(icon(ChevronRight))
  view.setAttribute('aria-label', 'View changes for ' + id)
  view.onclick = () => openDetails(entry)
  const actions = node('td')
  actions.append(view)
  tr.append(status, identifier, field, before, after, actions)
  return tr
}
function render({ rows, total, start }) {
  $('tbody').replaceChildren(...rows.map(createRow))
  $('table').hidden = !total
  $('#empty').hidden = !!total
  $('#empty').textContent = counts.all ? 'No matches. Try another search or filter.' :
    'No row changes for this key. All shared fields match.'
  $('#range').textContent = total ? count(start + 1) + '–' + count(start + rows.length) + ' of ' + rowsText(total) : '0 rows'
  $('#prev').disabled = !start
  $('#next').disabled = start + rows.length >= total
  $('.pages .line').hidden = !start && $('#next').disabled
  $('#csv').disabled = !total
  $('#results').hidden = false
}

function download({ blob, format }) {
  const a = node('a')
  a.href = URL.createObjectURL(blob)
  a.download = 'rowshift.' + format
  a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 30000)
}
menu.addEventListener('beforetoggle', event => {
  if (event.newState !== 'open') return
  const rect = $('#export').getBoundingClientRect()
  menu.style.right = Math.max(12, document.documentElement.clientWidth - rect.right) + 'px'
  menu.style.top = Math.max(8, Math.min(rect.bottom + 6, window.innerHeight - 155)) + 'px'
})
for (const format of ['csv', 'json']) {
  $('#' + format).onclick = () => {
    menu.hidePopover()
    if (timer) showPage(0)
    worker.postMessage({ type: 'export', format, ticket })
  }
}
load(sampleFiles(), true)
