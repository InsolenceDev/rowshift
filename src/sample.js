// Fictional stock snapshots with plain fields that require no quoting.
const items = [
  'Merino crew', 'Trek daypack', 'Steel bottle', 'Alpine fleece', 'Trail cap',
  'Foldaway stool', 'Ridgeline shell', 'Field journal', 'Camp lantern', 'Summit socks',
  'Climbing tape', 'Pocket stove', 'Enamel mug', 'Compass', 'Dry sack',
  'Rope tote', 'Picnic mat', 'Rain cover', 'Groundsheet', 'Sling bag',
  'Camp quilt', 'Running vest', 'Wool beanie', 'Light gloves', 'Utility pouch',
  'Sleeping pad', 'Repair kit', 'Micro towel', 'Tent pegs', 'Sun shirt',
  'Belt bag', 'Utility cord', 'Camp pillow', 'Bear canister', 'Hammock',
  'Headlamp', 'Day hike map', 'Pocket flask', 'Gear strap', 'Water filter',
  'Folding spoon',
]
const changes = {
  0: ['Price', '$48.00', '$42.00'],
  2: ['Stock', '124', '96'],
  5: ['Status', 'Available', 'Backorder'],
  8: ['Price', '$36.00', '$39.00'],
  12: ['Stock', '42', '8'],
  23: ['Status', 'Backorder', 'Available'],
}
function snapshot(after) {
  const headers = ['SKU', 'Product', 'Price', 'Stock', 'Status']
  const rows = items.flatMap((item, i) => {
    if (after ? [3, 17].includes(i) : [1, 6, 20].includes(i)) return []
    const row = ['TR-' + (1041 + i), item, '$' + (16 + i * 5 % 79) + '.00', 5 + i * 11 % 101, 'Available']
    const change = changes[i]
    if (change) row[headers.indexOf(change[0])] = change[after ? 2 : 1]
    if (row[4] === 'Backorder') row[3] = 0
    return [row.join(',')]
  })
  return [headers.join(','), ...rows].join('\n')
}
export function sampleFiles() {
  return [new File([snapshot(false)], 'inventory-march.csv'), new File([snapshot(true)], 'inventory-april.csv')]
}
