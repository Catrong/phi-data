import { createHash, randomUUID } from 'node:crypto'
import { lstatSync, mkdirSync, readFileSync, readdirSync, realpathSync, renameSync, unlinkSync, writeFileSync } from 'node:fs'
import { dirname, join, relative, resolve } from 'node:path'
import { parseArgs } from 'node:util'
import { isCatalogFile, validate } from './validate.mjs'

const targets = ['phi-plugin', 'phi-plugin-api']
const manifest = '.phi-data.json'
const hash = bytes => createHash('sha256').update(bytes).digest('hex')

function assertName(name) {
  if (name.split('/').some(part => !part || /^[ .]|[. ]$|[<>:"\\|?*\x00-\x1f]/u.test(part))) {
    throw new Error(`非法数据路径: ${name}`)
  }
}

function exists(path, directory) {
  const stat = lstatSync(path, { throwIfNoEntry: false })
  if (!stat) return false
  if (relative(path, realpathSync.native(path)) || (directory ? !stat.isDirectory() : !stat.isFile())) {
    throw new Error(`拒绝链接或异常类型: ${path}`)
  }
  return true
}

function assertDirectory(path) {
  const parent = dirname(path)
  if (parent !== path) assertDirectory(parent)
  exists(path, true)
}

function readData(root, prefix = '', files = new Map()) {
  for (const entry of readdirSync(join(root, prefix), { withFileTypes: true })) {
    const name = prefix + entry.name
    assertName(name)
    if (entry.isDirectory()) readData(root, name + '/', files)
    else if (entry.isFile()) files.set(name, readFileSync(join(root, name)))
    else throw new Error(`拒绝链接或异常类型: ${name}`)
  }
  return files
}

function previousFiles(path, target) {
  if (!exists(path, false)) return {}
  const { source, version, files, target: owner } = JSON.parse(readFileSync(path, 'utf8'))
  if (source !== 'phi-data' || owner !== target || !files || typeof files !== 'object' ||
      Array.isArray(files) || hash(JSON.stringify(files)) !== version) throw new Error(`无效清单: ${path}`)
  for (const name of Object.keys(files)) {
    assertName(name)
    if (target === 'phi-plugin-api' && name !== 'info.csv') throw new Error(`超出 API 同步范围: ${name}`)
  }
  return files
}

function replace(path, bytes) {
  mkdirSync(dirname(path), { recursive: true })
  const temp = `${path}.${randomUUID()}.tmp`
  writeFileSync(temp, bytes, { flag: 'wx' })
  renameSync(temp, path)
}

export function syncTarget(data, target, root, check = false) {
  if (!targets.includes(target) || !data.has('info.csv')) throw new Error('目标无效或缺少 info.csv')
  const dir = resolve(root, 'resources/info')
  assertDirectory(dir)
  if (!exists(resolve(root), true)) throw new Error(`目标仓库不存在: ${root}`)
  const index = join(dir, manifest)
  const old = previousFiles(index, target)
  const names = target === 'phi-plugin' ? [...data.keys()].sort() : ['info.csv']
  const files = Object.fromEntries(names.map(name => [name, hash(data.get(name))]))
  const version = hash(JSON.stringify(files))
  const bytes = Buffer.from(JSON.stringify({ source: 'phi-data', target, version, files }, null, 2) + '\n')
  const changes = []
  const seen = new Set()
  for (const name of new Set([...names, ...Object.keys(old)])) {
    assertName(name)
    if (!isCatalogFile(name)) throw new Error(`超出曲库同步范围: ${name}`)
    if (seen.has(name.toLowerCase())) throw new Error(`路径大小写冲突: ${name}`)
    seen.add(name.toLowerCase())
    const path = join(dir, name)
    assertDirectory(dirname(path))
    const current = exists(path, false) ? hash(readFileSync(path)) : undefined
    if (Object.hasOwn(files, name)) {
      if (current !== files[name]) changes.push(() => replace(path, data.get(name)))
    } else if (current) {
      if (current !== old[name]) throw new Error(`拒绝删除已修改文件: ${path}`)
      changes.push(() => unlinkSync(path))
    }
  }
  if (!exists(index, false) || !bytes.equals(readFileSync(index))) changes.push(() => replace(index, bytes))
  if (!check) for (const apply of changes) apply()
  return changes.length
}

if (import.meta.main) {
  const { values } = parseArgs({ options: {
    only: { type: 'string' }, check: { type: 'boolean' }, 'target-dir': { type: 'string' },
  } })
  const { only, check, 'target-dir': root } = values
  if ((only !== undefined && !targets.includes(only)) || (root !== undefined && (!only || !root))) {
    throw new Error('用法: pnpm sync [--only phi-plugin|phi-plugin-api [--target-dir 目录]] [--check]')
  }
  const dataDir = resolve(import.meta.dirname, '../data')
  assertDirectory(dataDir)
  const data = readData(dataDir)
  await validate(dataDir)
  for (const target of only ? [only] : targets) {
    const count = syncTarget(data, target, root ?? resolve(import.meta.dirname, '../..', target), check)
    console.log(`${target}: ${check ? '差异' : '同步变更'} ${count} 项`)
    if (check && count) process.exitCode = 1
  }
}
