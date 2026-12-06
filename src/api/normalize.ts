import type { Scalar, Structure, ValuesUpdate } from '../model/types'
import { store } from '../model/store'

export interface OddValue { id: number; t: number; raw: string; where: string }
export let oddValues: OddValue[] = []

export function convertValue(t: number | undefined, v: unknown, id = 0, where = ''): Scalar {
  if (v === null || v === undefined) return null
  if (typeof v !== 'string') return v as Scalar
  if (t === 20) return v
  const s = v.trim()
  if (t === 2) {
    if (s === 'true' || s === '1') return true
    if (s === 'false' || s === '0') return false
  }
  if (s !== '' && /^[-+]?(\d+\.?\d*|\.\d+)([eE][-+]?\d+)?$/.test(s)) return Number(s)
  if (t === undefined) return s === 'true' ? true : s === 'false' ? false : v
  if (oddValues.length < 40) oddValues.push({ id, t, raw: v.slice(0, 40), where })
  return t === 2 || t === 4 || t === 6 || t === 16 || t === 8 ? null : v
}

const num = (v: unknown, id: number, where: string): number | null => {
  const x = convertValue(4, v, id, where)
  return typeof x === 'number' ? x : null
}

export function normalizeStructure(s: Structure): Structure {
  oddValues = []
  for (const d of s.devices) for (const c of d.ch) for (const p of c.dp) {
    const where = `${d.n} / ${c.n} / ${p.k}`
    p.v = convertValue(p.t, p.v, p.id, where)

    const list = p.s === 29 && p.l ? p.l.split(';') : null
    const lim = (x: unknown, fallback: number, w: string) => {
      if (list && typeof x === 'string' && !/^-?\d/.test(x.trim())) { const i = list.indexOf(x.trim()); return i >= 0 ? i : fallback }
      return num(x, p.id, w)
    }
    if (p.mi !== undefined) p.mi = lim(p.mi, 0, where + ' (min)')
    if (p.ma !== undefined) p.ma = lim(p.ma, list ? list.length - 1 : 0, where + ' (max)')
  }
  for (const v of s.sysvars) {
    v.v = convertValue(v.t, v.v, v.id, `Variable ${v.n}`)
    if (v.mi !== undefined) v.mi = num(v.mi, v.id, `Variable ${v.n} (min)`)
    if (v.ma !== undefined) v.ma = num(v.ma, v.id, `Variable ${v.n} (max)`)
  }
  return s
}

export function normalizeValues(u: ValuesUpdate): ValuesUpdate {
  const snap = store.snap
  u.dp = u.dp.map(([id, v, ts]) => [id, convertValue(snap.dps.get(id)?.dp.t, v, id, 'Aktualisierung'), ts])
  u.sv = u.sv.map((r) => {
    const t = snap.sysvars.find((x) => x.id === r[0])?.t
    const out = [...r] as typeof r
    out[1] = convertValue(t, r[1], r[0], 'Aktualisierung')
    return out
  })
  return u
}
