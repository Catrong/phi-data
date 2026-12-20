import test from 'node:test'
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { parse } from 'csv-parse/sync'

test('网站两张无表头表按相同 ID 输出谱师与定数', () => {
  const root = join(import.meta.dirname, '..')
  execFileSync(process.execPath, ['scripts/build.mjs'], { cwd: root, stdio: 'inherit' })
  const read = name => readFileSync(join(root, name), 'utf8')
  const split = text => text.split('\n').map(line => line.split('\t'))
  const songs = parse(read('data/info.csv'), { columns: true, delimiter: '\t', quote: false, bom: true, skip_empty_lines: true })
  assert.deepEqual(split(read('dist/site/info.tsv')), songs.map(s =>
    [s.id, s.song, s.composer, s.illustrator, s.EZC, s.HDC, s.INC, s.ATC]))
  assert.deepEqual(split(read('dist/site/difficulty.tsv')), songs.map(s => [s.id, s.EZ, s.HD, s.IN, s.AT]))
  assert.equal(read('dist/site/infolist.json'), read('data/infolist.json'))
})
