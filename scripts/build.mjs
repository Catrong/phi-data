import { copyFileSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { parse } from 'csv-parse/sync'
import { validate } from './validate.mjs'

const data = resolve(import.meta.dirname, '../data')
const site = resolve(import.meta.dirname, '../dist/site')
await validate(data)
const rows = parse(readFileSync(join(data, 'info.csv')), {
  columns: true, delimiter: '\t', quote: false, bom: true, skip_empty_lines: true,
})

function table(columns) {
  return rows.map(row => columns.map(key => {
    if (!Object.hasOwn(row, key)) throw new Error(`缺少列: ${key}`)
    return row[key]
  }).join('\t')).join('\n')
}

const info = table(['id', 'song', 'composer', 'illustrator', 'EZC', 'HDC', 'INC', 'ATC'])
const difficulty = table(['id', 'EZ', 'HD', 'IN', 'AT'])
mkdirSync(site, { recursive: true })
writeFileSync(join(site, 'info.tsv'), info)
writeFileSync(join(site, 'difficulty.tsv'), difficulty)
copyFileSync(join(data, 'infolist.json'), join(site, 'infolist.json'))
console.log(`已生成 ${rows.length} 首曲目的网页数据`)
