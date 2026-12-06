export class RpcError extends Error {
  code: number
  constructor(code: number, message: string) {
    super(message)
    this.code = code
  }
  excerpt?: string
  get isAuth() {

    return this.code === 400
  }

  get userLevel(): number | null {
    const m = /needed (\d+)/.exec(this.message)
    return m ? Number(m[1]) : null
  }
}

export interface Transport {
  call(method: string, params: Record<string, unknown>): Promise<unknown>
}

const LATIN1_MAP: Record<string, string> = { '→': '->', '⇒': '=>', '←': '<-', '–': '-', '—': '-', '„': '"', '“': '"', '”': '"', '‚': "'", '‘': "'", '’': "'", '…': '...', '€': 'EUR', '•': '*', '\u00a0': ' ' }
export const latin1Safe = (s: string) => s.replace(/[^\u0000-\u00ff]/gu, (c) => LATIN1_MAP[c] ?? '?')
function encodeBody(obj: unknown): string {
  return latin1Safe(JSON.stringify(obj)).replace(/[\u007f-￿]/g, (c) => '\\u' + c.charCodeAt(0).toString(16).padStart(4, '0'))
}

function decodeBody(buf: ArrayBuffer): string {
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(buf)
  } catch {
    return new TextDecoder('iso-8859-1').decode(buf)
  }
}

export class HttpTransport implements Transport {
  url: string
  constructor(base = '') {
    this.url = base.replace(/\/$/, '') + '/api/homematic.cgi'
  }
  async call(method: string, params: Record<string, unknown>) {
    const ctrl = new AbortController()
    const timer = setTimeout(() => ctrl.abort(), method === 'ReGa.runScript' ? 180000 : 30000)
    let res: Response
    try {
      res = await fetch(this.url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: encodeBody({ version: '1.1', method, params }),
        signal: ctrl.signal,
        cache: 'no-store',
      })
    } catch (e) {
      throw new RpcError(-1, ctrl.signal.aborted ? 'Zeitüberschreitung – die Zentrale antwortet nicht.' : 'Keine Verbindung zur Zentrale.')
    } finally {
      clearTimeout(timer)
    }
    if (!res.ok) throw new RpcError(res.status, `HTTP ${res.status}`)
    const text = decodeBody(await res.arrayBuffer())
    let json: { result: unknown; error: null | { code: number; message: string } }
    try {
      json = JSON.parse(text)
    } catch {
      throw new RpcError(-2, 'Ungültige Antwort der Zentrale.')
    }
    if (json.error) throw new RpcError(json.error.code, json.error.message)
    return json.result
  }
}

export function sanitizeScriptJson(text: string): string {
  return text
    .replace(/[\u0000-\u001f\u007f]/g, ' ')
    .replace(/([:,\[])\s*-?(nan|inf|infinity)\b/gi, '$1null')
}

export interface JsonIssue { pos: number; excerpt: string; what: string }

export function lenientJson(src: string): { value: unknown; issues: JsonIssue[] } {
  let i = 0
  const issues: JsonIssue[] = []
  const note = (what: string, at = i) => { if (issues.length < 50) issues.push({ pos: at, what, excerpt: src.slice(Math.max(0, at - 120), at + 60) }) }
  const ws = () => { while (i < src.length && ' \t\n\r'.includes(src[i])) i++ }

  const skip = () => {
    let depth = 0
    while (i < src.length) {
      const c = src[i]
      if (c === '"') { str(); continue }
      if (c === '{' || c === '[') depth++
      else if (c === '}' || c === ']') { if (depth === 0) return; depth-- }
      else if (c === ',' && depth === 0) return
      i++
    }
  }
  const str = (): string => {
    i++
    let out = ''
    while (i < src.length) {
      const c = src[i++]
      if (c === '"') return out
      if (c === '\\') {
        const e = src[i++]
        if (e === 'u') { const h = src.slice(i, i + 4); if (/^[0-9a-fA-F]{4}$/.test(h)) { out += String.fromCharCode(parseInt(h, 16)); i += 4 } else out += 'u' }
        else out += ({ n: '\n', t: '\t', r: '\r', b: '\b', f: '\f' } as Record<string, string>)[e] ?? e
      } else out += c < ' ' ? ' ' : c
    }
    note('String nicht abgeschlossen'); return out
  }
  const val = (): unknown => {
    ws()
    const c = src[i]
    if (c === '"') return str()
    if (c === '{') {
      i++; const o: Record<string, unknown> = {}
      for (;;) {
        ws()
        if (src[i] === '}') { i++; return o }
        if (i >= src.length) { note('Objekt nicht abgeschlossen'); return o }
        if (src[i] !== '"') { note('Schlüssel erwartet'); skip(); if (src[i] === ',') { i++; continue } if (src[i] === '}') { i++; return o } if (src[i] === ']') { note('falsche Klammer'); return o } continue }
        const k = str(); ws()
        if (src[i] !== ':') { note('Doppelpunkt erwartet'); skip() } else { i++; o[k] = val() }
        ws()
        if (src[i] === ',') { i++; continue }
        if (src[i] === '}') { i++; return o }
        note('Komma oder } erwartet'); skip(); if (src[i] === ',') i++; else if (src[i] === '}') { i++; return o } else return o
      }
    }
    if (c === '[') {
      i++; const a: unknown[] = []
      for (;;) {
        ws()
        if (src[i] === ']') { i++; return a }
        if (i >= src.length) { note('Liste nicht abgeschlossen'); return a }
        a.push(val()); ws()
        if (src[i] === ',') { i++; continue }
        if (src[i] === ']') { i++; return a }
        note('Komma oder ] erwartet'); skip(); if (src[i] === ',') i++; else if (src[i] === ']') { i++; return a } else return a
      }
    }
    const m = /^-?\d+(\.\d+)?([eE][+-]?\d+)?/.exec(src.slice(i, i + 40))
    const after = m ? src[i + m[0].length] : ''
    if (m && (after === undefined || /[\s,}\]]/.test(after))) { i += m[0].length; return Number(m[0]) }
    for (const [lit, v] of [['true', true], ['false', false], ['null', null]] as const) {
      if (src.startsWith(lit, i) && /[\s,}\]]|^$/.test(src[i + lit.length] ?? '')) { i += lit.length; return v }
    }
    const at = i; skip(); note(`ungültiger Wert „${src.slice(at, Math.min(i, at + 30))}“`, at); return null
  }
  const value = val()
  ws()
  if (i < src.length) note('Zeichen nach dem Ende')
  return { value, issues }
}

export let lastJsonIssues: JsonIssue[] = []

export function parseScriptJson<T>(text: unknown): T {
  if (typeof text !== 'string' || !text.trim()) throw new RpcError(-3, 'Das ReGa-Skript lieferte keine Daten (Skriptfehler oder ReGa nicht bereit).')
  try {
    const v = JSON.parse(text) as T
    lastJsonIssues = []
    return v
  } catch {
    const cleaned = sanitizeScriptJson(text)
    try {
      const v = JSON.parse(cleaned) as T
      lastJsonIssues = []
      return v
    } catch {
      const { value, issues } = lenientJson(cleaned)
      lastJsonIssues = issues
      const fatal = !value || typeof value !== 'object' || issues.some((x) => /nicht abgeschlossen|nach dem Ende/.test(x.what))
      if (!fatal && issues.length < 50) {
        console.warn('CCU Glassdesign: Antwort repariert', issues)
        return value as T
      }
      const first = issues[0]
      const err = new RpcError(-4, `Antwort der Zentrale nicht lesbar (${text.length} Zeichen${first ? `, ${first.what} bei Zeichen ${first.pos}` : ''}).`)
      err.excerpt = first ? first.excerpt : cleaned.slice(0, 120)
      throw err
    }
  }
}

export function parseTclList(s: string | undefined): string[] {
  if (!s) return []
  const out: string[] = []
  let i = 0
  while (i < s.length) {
    while (s[i] === ' ') i++
    if (i >= s.length) break
    if (s[i] === '{') {
      let depth = 1
      let j = i + 1
      while (j < s.length && depth) {
        if (s[j] === '{') depth++
        else if (s[j] === '}') depth--
        j++
      }
      out.push(s.slice(i + 1, j - 1))
      i = j
    } else {
      let j = i
      while (j < s.length && s[j] !== ' ') j++
      out.push(s.slice(i, j))
      i = j
    }
  }
  return out
}
