import assert from "node:assert/strict"
import { cp, mkdtemp, readFile, rm, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import test from "node:test"
import { validate } from "../scripts/validate.mjs"

const source = join(import.meta.dirname, "../data")

test("完整曲库的历史格式和特殊曲目均可读取", async () => {
    const { files, songs } = await validate(source)
    assert.ok(files > 0 && songs > 0)
})

test("拒绝损坏的分发数据", async t => {
    const dir = await mkdtemp(join(tmpdir(), "phi-validate-"))
    t.after(() => rm(dir, { recursive: true, force: true }))
    await cp(source, dir, { recursive: true })

    async function reject(file, mutate, error) {
        const path = join(dir, file)
        const original = await readFile(path, "utf8")
        await writeFile(path, mutate(original))
        await assert.rejects(validate(dir), error)
        await writeFile(path, original)
    }

    await reject("info.csv", text => [...text.split("\n").slice(0, 2), text.split("\n")[1]].join("\n"), /重复/)
    await reject("info.csv", text => text.replace(/\t[0-9]+[.][0-9]+/, "\t-1"), /定数无效/)
    await reject("nicklist.yaml", text => text + "\nmissing-id: [别名]", /未知曲目/)
    await reject("notesInfo.json", text => {
        const notes = JSON.parse(text)
        Object.values(Object.values(notes)[0])[0].t[0] = -1
        return JSON.stringify(notes)
    }, /物量无效/)
    await reject("avatar.txt", () => "A\r\n\r\nB", /头像名称为空/)
    await reject("taptap-updates.json", text => {
        const records = JSON.parse(text)
        return JSON.stringify([...records, records[0]])
    }, /版本号重复/)
    await reject("songVersion.csv", text => text.replace(/,\d+/, ",999999999"), /引用未知版本/)
    await reject("chapters.json", () => "[", /chapters[.]json/)
})
