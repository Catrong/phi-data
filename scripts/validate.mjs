import { readdir, readFile } from "node:fs/promises"
import { join } from "node:path"
import { parse } from "csv-parse/sync"
import { parse as parseYaml } from "yaml"

const levels = ["EZ", "HD", "IN", "AT"]
const fullHeader = ["id", "song", "composer", "illustrator", "EZC", "HDC", "INC", "ATC", ...levels]
const required = ["info.csv", "songVersion.csv", "avatar.txt", "taptap-updates.json", "infolist.json", "notesInfo.json", "oldNotesInfo.json",
    "chapters.json", "chaplist.yaml", "nicklist.yaml", "spinfo.json", "charters.json"]

export function isCatalogFile(file) {
    return required.includes(file) || /^(DLC[/][^/]+[.]json|oldInfo[/][0-9]+[/](info[.]json|change[.]csv))$/.test(file)
}

function check(valid, message) {
    if (!valid) throw new Error(message)
}

function table(file, text) {
    const version = file === "songVersion.csv"
    const delimiter = version ? "," : "\t"
    const [header, ...rows] = parse(text, { delimiter, bom: true, quote: false, skip_empty_lines: true })
    const headers = version ? [["id", "version"]] : [fullHeader]
    if (file.startsWith("oldInfo/")) headers.push(["id", ...levels])
    check(rows.length && headers.some(h => h.join(delimiter) === header.join(delimiter)), "表头错误或没有数据")
    const result = new Map()
    for (const [id, ...values] of rows) {
        check(id.trim() && !result.has(id), `曲目 ID 为空或重复: ${id}`)
        if (version) {
            check(/^[1-9][0-9]*$/.test(values[0]), `${id} 版本无效`)
        } else {
            const ratings = values.slice(-levels.length)
            if (file === "info.csv") check(values[0].trim() && ratings.some(Boolean), `${id} 缺少曲名或定数`)
            ratings.forEach((v, i) => {
                check(!v || (/^[0-9]+([.][0-9]+)?$/.test(v) && Number.isFinite(+v) && +v > 0), `${id} ${levels[i]} 定数无效: ${v}`)
            })
        }
        result.set(id, values.slice(-levels.length))
    }
    return result
}

function parseFile(file, text) {
    if (file.endsWith(".csv")) return table(file, text)
    if (file === "avatar.txt") {
        const avatars = text.replace(/\r?\n$/, "").split(/\r?\n/)
        check(avatars.every(name => name.trim() && !/[\0\r]/.test(name)), "头像名称为空或含非法字符")
        return avatars
    }
    const value = file.endsWith(".yaml") ? parseYaml(text, { maxAliasCount: 0 }) : JSON.parse(text)
    if (file === "taptap-updates.json") {
        check(Array.isArray(value) && value.length, "需要非空版本列表")
        const codes = new Set()
        for (const item of value) {
            const code = item?.version_code
            check(Number.isSafeInteger(code) && code > 0 && item.version === String(code), "版本号无效")
            check(!codes.has(item.version), `版本号重复: ${code}`)
            check(typeof item.version_label === "string" && item.version_label.trim(), "缺少版本名")
            check(Number.isSafeInteger(item.update_date) && item.update_date > 0, "更新日期无效")
            codes.add(item.version)
        }
        return codes
    }
    if (file === "chapters.json" || file.startsWith("DLC/")) {
        check(Array.isArray(value) && value.length, "需要非空列表")
        if (file.startsWith("DLC/")) {
            value.forEach((title, index) => {
                check(typeof title === "string", `第 ${index + 1} 项不是字符串`)
                if (!title.trim()) console.warn(`${file} 第 ${index + 1} 项曲名为空`)
            })
        }
        return value
    }
    check(value && typeof value === "object" && !Array.isArray(value) && Object.keys(value).length, "需要非空对象")
    if (file.startsWith("oldInfo/")) check(typeof value.version_label === "string" && value.version_label.trim(), "缺少版本名")
    if (file.endsWith(".yaml")) {
        for (const [id, aliases] of Object.entries(value)) {
            check(Array.isArray(aliases) && aliases.length && aliases.every(a => Number.isFinite(a) || (typeof a === "string" && a.trim())), `${id} 别名无效`)
        }
    }
    if (file === "notesInfo.json" || file === "oldNotesInfo.json") {
        for (const [id, charts] of Object.entries(value)) {
            for (const [level, chart] of Object.entries(charts)) {
                const counts = chart?.t
                check(Array.isArray(counts) && counts.length === 4 && counts.every(n => Number.isSafeInteger(n) && n >= 0), `${id} ${level} 物量无效`)
            }
        }
    }
    return value
}

function checkLinks(data) {
    const songs = data["info.csv"]
    const notes = data["notesInfo.json"]
    const versions = data["songVersion.csv"]
    for (const [id, [code]] of versions) {
        check(data["taptap-updates.json"].has(code), `songVersion.csv ${id} 引用未知版本 ${code}`)
    }
    const inChapter = new Set()
    for (const { code, songs: list } of data["chapters.json"]) {
        check(Object.hasOwn(data["chaplist.yaml"], code) && Array.isArray(list), `chapters.json 章节无效: ${code}`)
        for (const id of list) {
            check(songs.has(id), `chapters.json ${code} 未知曲目: ${id}`)
            inChapter.add(id)
        }
    }
    for (const [id, ratings] of songs) {
        check(inChapter.has(id), `chapters.json 缺少 ${id}`)
        check(versions.has(id), `songVersion.csv 缺少 ${id}`)
        check(Object.hasOwn(data["infolist.json"], id), `infolist.json 缺少 ${id}`)
        levels.forEach((level, i) => {
            check(Boolean(ratings[i]) === Boolean(notes[id]?.[level]), `notesInfo.json ${id} ${level} 与定数不匹配`)
        })
    }
    for (const file of ["nicklist.yaml", "infolist.json", "notesInfo.json", "songVersion.csv"]) {
        const ids = file === "songVersion.csv" ? versions.keys() : Object.keys(data[file])
        for (const id of ids) check(songs.has(id) || Object.hasOwn(data["spinfo.json"], id), `${file} 未知曲目: ${id}`)
    }
}

export async function validate(dataDir) {
    const files = []
    async function collect(dir) {
        for (const entry of await readdir(join(dataDir, dir), { withFileTypes: true })) {
            const file = dir + entry.name
            if (entry.isDirectory()) await collect(file + "/")
            else {
                check(entry.isFile() && isCatalogFile(file), `不支持的文件: ${file}`)
                files.push(file)
            }
        }
    }
    await collect("")
    for (const file of required) check(files.includes(file), `缺少 ${file}`)
    for (const dir of ["DLC/", "oldInfo/"]) check(files.some(f => f.startsWith(dir)), `缺少 ${dir} 数据`)
    const data = {}
    for (const file of files) {
        try {
            const text = new TextDecoder("utf-8", { fatal: true }).decode(await readFile(join(dataDir, file)))
            const value = parseFile(file, text)
            if (required.includes(file)) data[file] = value
            if (file.startsWith("oldInfo/")) {
                const dir = file.split("/")[1]
                for (const name of ["info.json", "change.csv"]) check(files.includes(`oldInfo/${dir}/${name}`), `缺少配套 ${name}`)
            }
        } catch (error) {
            throw new Error(`${file}: ${error.message}`, { cause: error })
        }
    }
    checkLinks(data)
    return { files: files.length, songs: data["info.csv"].size }
}

if (import.meta.main) {
    const { files, songs } = await validate(join(import.meta.dirname, "../data"))
    console.log(`校验通过：${files} 个文件，${songs} 首曲目`)
}
