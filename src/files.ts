import fs from 'node:fs'
import path from 'node:path'
import { createHash, randomUUID, randomInt } from 'node:crypto'
import { parse, stringify } from 'yaml'
import { z } from 'zod'

export function ensure(value: unknown, message: string): asserts value {
  if (!value) throw new Error(message)
}
export const hash = (value: string | Buffer) => createHash('sha256').update(value).digest('hex')
export const digest = (value: unknown) => hash(JSON.stringify(value))
export const read = (p: string) => fs.readFileSync(p, 'utf8')
export function optional(p: string) {
  try {
    return read(p)
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code === 'ENOENT') return undefined
    throw e
  }
}
// Never traverse a project-controlled junction while writing managed files.
export function within(root: string, relative: string) {
  ensure(!path.isAbsolute(relative) && !relative.includes(':'), `Invalid path: ${relative}`)
  let target = path.resolve(root)
  for (const part of relative.split(/[\\/]/)) {
    ensure(part && part !== '.' && part !== '..', `Unsafe path: ${relative}`)
    target = path.join(target, part)
    ensure(!fs.lstatSync(target, { throwIfNoEntry: false })?.isSymbolicLink(), `Refusing link: ${target}`)
  }
  return target
}
export function locked<T>(p: string, fn: () => T) {
  fs.mkdirSync(path.dirname(p), { recursive: true })
  const lock = p + '.lock'
  const fd = fs.openSync(lock, 'wx')
  try {
    return fn()
  } finally {
    fs.closeSync(fd)
    fs.unlinkSync(lock)
  }
}
export function atomic(p: string, text: string, expected: string | undefined, mode?: number) {
  locked(p, () => {
    ensure(optional(p) === expected, `Concurrent update: ${p}`)
    const tmp = `${p}.${randomUUID()}.tmp`
    try {
      const prev = fs.lstatSync(p, { throwIfNoEntry: false })
      ensure(!prev?.isSymbolicLink(), `Refusing link: ${p}`)
      fs.writeFileSync(tmp, text, { flag: 'wx', mode: mode ?? prev?.mode ?? 0o600, flush: true })
      fs.renameSync(tmp, p)
    } finally {
      fs.rmSync(tmp, { force: true })
    }
  })
}
export const yaml = (text: string): unknown => parse(text, { maxAliasCount: 0, uniqueKeys: true })
export function front(text: string) {
  const match = /^\uFEFF?---\r?\n([\s\S]*?)\r?\n---(?:\r?\n|$)/.exec(text)
  ensure(match, 'Missing or malformed YAML front matter')
  return {
    data: z.record(z.string(), z.unknown()).parse(yaml(match[1])),
    body: text.slice(match[0].length),
  }
}
export function markdown(data: object, body: string) {
  return `---\n${stringify(data, { lineWidth: 0 })}---\n${body}`
}
const alphabet = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'
export function newId(
  prefix: 'CF' | 'ADR',
  taken: Iterable<string>,
  random = (max: number) => randomInt(max),
) {
  const date = new Date().toISOString().slice(0, 10).replaceAll('-', '')
  const used = new Set(taken)
  for (let i = 0; i < 32; i++) {
    const id = `${prefix}-${date}-${Array.from({ length: 6 }, () => alphabet[random(alphabet.length)]).join('')}`
    if (!used.has(id)) return id
  }
  throw new Error('ID collision: retry')
}
export const slug = z
  .string()
  .regex(/^[a-z][a-z0-9]*(?:-[a-z0-9]+)*$/)
  .max(90)
export const changeId = z.string().regex(/^CF-\d{8}-[A-HJ-KM-NP-Z2-9]{6}$/)
export const adrId = z.string().regex(/^ADR-\d{8}-[A-HJ-KM-NP-Z2-9]{6}$/)
export const line = z
  .string()
  .trim()
  .min(1)
  .regex(/^[^\r\n\0]+$/)
export function resolveId(query: string, ids: string[]) {
  const exact = ids.filter((i) => i === query)
  const choices = exact.length
    ? exact
    : ids.filter((i) => /^(CF|ADR)-/.test(i) && i.split('-').at(-1) === query.toUpperCase())
  ensure(
    choices.length === 1,
    choices.length
      ? `Ambiguous ${query}: ${choices.join(', ')}`
      : `Unknown ID ${query}; check history or use --at`,
  )
  return choices[0]
}
