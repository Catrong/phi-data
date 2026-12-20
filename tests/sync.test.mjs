import test from 'node:test'
import assert from 'node:assert/strict'
import { existsSync, mkdtempSync, mkdirSync, readFileSync, realpathSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { syncTarget } from '../scripts/sync.mjs'

function fixture(t, target = 'phi-plugin') {
  const root = mkdtempSync(join(realpathSync(tmpdir()), 'phi-sync-'))
  t.after(() => rmSync(root, { recursive: true, force: true }))
  const data = new Map([['info.csv', Buffer.from('song')], ['DLC/a.json', Buffer.from('{}')]])
  const file = name => join(root, 'resources/info', name)
  const sync = check => syncTarget(data, target, root, check)
  return { root, data, file, sync }
}

test('检查不写入，重复同步无变化，清理仅涉及受管文件', t => {
  const { data, file, sync } = fixture(t)
  assert.equal(sync(true), 3)
  assert.equal(existsSync(file('')), false)
  assert.equal(sync(), 3)
  assert.equal(sync(), 0)
  writeFileSync(file('help.json'), 'keep')
  data.delete('DLC/a.json')
  assert.equal(sync(true), 2)
  assert.equal(existsSync(file('DLC/a.json')), true)
  sync()
  assert.equal(existsSync(file('DLC/a.json')), false)
  assert.equal(readFileSync(file('help.json'), 'utf8'), 'keep')
})

test('API 只同步 info.csv，检测并修复内容漂移', t => {
  const { file, sync } = fixture(t, 'phi-plugin-api')
  sync()
  assert.equal(existsSync(file('DLC')), false)
  writeFileSync(file('info.csv'), 'bad')
  assert.equal(sync(true), 1)
  sync()
  assert.equal(readFileSync(file('info.csv'), 'utf8'), 'song')
})

test('禁止删除本地已改动的旧数据', t => {
  const { file, data, sync } = fixture(t)
  sync()
  writeFileSync(file('DLC/a.json'), 'local')
  data.delete('DLC/a.json')
  assert.throws(() => sync(), /拒绝删除/)
})

test('拒绝越界路径及篡改的清单', t => {
  const { file, data, sync } = fixture(t)
  sync()
  for (const path of ['../escape', 'C:/escape', '..\\escape', '/escape', '.phi-data.json']) {
    data.set(path, Buffer.from('bad'))
    assert.throws(() => sync(), /非法数据路径/)
    data.delete(path)
  }
  data.set('help.json', Buffer.from('bad'))
  assert.throws(() => sync(), /超出曲库同步范围/)
  data.delete('help.json')
  writeFileSync(file('.phi-data.json'), '{}')
  assert.throws(() => sync(), /无效清单/)
})

test('拒绝通过目录链接写入其他位置', t => {
  const { root, file, sync } = fixture(t)
  mkdirSync(file(''), { recursive: true })
  symlinkSync(root, file('DLC'), 'junction')
  assert.throws(() => sync(), /拒绝链接/)
  assert.equal(existsSync(join(root, 'a.json')), false)
})
