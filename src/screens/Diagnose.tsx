declare const __APP_VERSION__: string
import { useState } from 'react'
import { ccu } from '../api/ccu'
import { RpcError, lastJsonIssues, parseScriptJson } from '../api/rpc'
import { scripts } from '../api/scripts'
import { Icon } from '../ui/icons'
import { List, Row, Screen, Section, Spinner } from '../ui/kit'
import { toast } from '../ui/toast'
import type { Structure } from '../model/types'
import { normalizeStructure, oddValues } from '../api/normalize'

let lastRaw = ''

interface Step { name: string; ok: boolean | null; detail: string }

export async function runDiagnosis(onStep: (s: Step[]) => void): Promise<Step[]> {
  const steps: Step[] = []
  const push = (s: Step) => { steps.push(s); onStep([...steps]) }
  const t = async (name: string, fn: () => Promise<string>) => {
    const start = performance.now()
    try {
      const d = await fn()
      push({ name, ok: true, detail: `${d} (${Math.round(performance.now() - start)} ms)` })
      return true
    } catch (e) {
      const ex = e instanceof RpcError && e.excerpt ? `\nAusschnitt: …${e.excerpt}…` : ''
      push({ name, ok: false, detail: `${e instanceof RpcError ? `[${e.code}] ` : ''}${e instanceof Error ? e.message : String(e)}${ex}` })
      return false
    }
  }
  push({ name: 'App', ok: true, detail: `CCU Glassdesign ${__APP_VERSION__} · ${navigator.userAgent.replace(/^Mozilla\/5\.0 /, '')}` })
  await t('Logikschicht (ReGa)', async () => String(await ccu.transport.call('ReGa.isPresent', {})))
  await t('Sitzung', async () => { await ccu.call('Session.renew'); return `gültig (${ccu.username})` })
  await t('Administratorrechte', async () => `ja, Firmware ${await ccu.call('CCU.getVersion')}`)
  const okScript = await t('Test-Skript', async () => {
    const r = await ccu.script('Write("ok " # system.Date("%Y-%m-%d %H:%M:%S").ToTime().ToInteger());')
    if (!String(r).startsWith('ok')) throw new Error(`Antwort: ${JSON.stringify(r).slice(0, 120)}`)
    return String(r)
  })
  if (okScript) {
    let raw = ''
    await t('Struktur laden', async () => { raw = await ccu.script(scripts.structure()); lastRaw = raw; return `${raw.length} Zeichen` })
    if (raw) {
      await t('Struktur lesen', async () => {
        const s = normalizeStructure(parseScriptJson<Structure>(raw))
        lastRaw = raw
        const ch = s.devices.reduce((n, d) => n + d.ch.length, 0)
        const fix = lastJsonIssues.length ? `\nREPARIERT (${lastJsonIssues.length}):\n` + lastJsonIssues.slice(0, 8).map((x) => `  - ${x.what} bei Zeichen ${x.pos}: …${x.excerpt.replace(/\s+/g, ' ')}…`).join('\n') : ''
        const odd = oddValues.length ? `\nUNGEWÖHNLICHE WERTE (${oddValues.length}):\n` + oddValues.slice(0, 8).map((x) => `  - ${x.where}: „${x.raw}“ (Typ ${x.t})`).join('\n') : ''
        return `${s.devices.length} Geräte, ${ch} Kanäle, ${s.rooms.length} Räume, ${s.programs.length} Programme, ${s.sysvars.length} Variablen${fix}${odd}`
      })
    }
  }
  return steps
}

export function report(steps: Step[]) {
  return steps.map((s) => `${s.ok === null ? '…' : s.ok ? 'OK ' : 'FEHLER'} ${s.name}: ${s.detail}`).join('\n')
}

export function DiagnoseScreen() {
  const [steps, setSteps] = useState<Step[]>([])
  const [busy, setBusy] = useState(false)
  const start = async () => {
    setBusy(true)
    setSteps([])
    await runDiagnosis(setSteps)
    setBusy(false)
  }
  return (
    <Screen title="Diagnose">
      <Section footer="Prüft Verbindung, Rechte und das Laden der Geräte. Den Bericht kannst du kopieren und weitergeben.">
        <List>
          <Row icon="wrench" iconBg="var(--blue)" title={busy ? 'Prüfung läuft …' : 'Prüfung starten'} onClick={busy ? undefined : start} right={busy ? <Spinner /> : undefined} />
        </List>
      </Section>
      {steps.length > 0 && (
        <Section title="Ergebnis">
          <List>
            {steps.map((s, i) => (
              <Row key={i} icon={s.ok ? 'check' : 'warn'} iconBg={s.ok ? 'var(--green)' : 'var(--red)'} title={s.name}
                subtitle={<span style={{ whiteSpace: 'pre-wrap', userSelect: 'text', WebkitUserSelect: 'text' }}>{s.detail}</span>} />
            ))}
          </List>
          <div className="pill-row" style={{ marginTop: 14 }}>
            <button className="pill-btn glass" onClick={() => copy(report(steps))}><Icon name="list" size={18} /> Bericht kopieren</button>
            {lastRaw && <button className="pill-btn glass" onClick={saveRaw}><Icon name="inbox" size={18} /> Rohdaten sichern</button>}
          </div>
        </Section>
      )}
    </Screen>
  )
}

function saveRaw() {
  const url = URL.createObjectURL(new Blob([lastRaw], { type: 'application/json' }))
  const a = document.createElement('a')
  a.href = url
  a.download = `glassdesign-struktur-${new Date().toISOString().slice(0, 10)}.json`
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 5000)
}

async function copy(text: string) {
  try {
    await navigator.clipboard.writeText(text)
    toast('Bericht kopiert')
  } catch {

    const ta = document.createElement('textarea')
    ta.value = text
    document.body.appendChild(ta)
    ta.select()
    try { document.execCommand('copy'); toast('Bericht kopiert') } catch { toast('Kopieren nicht möglich – bitte markieren', 'error') }
    ta.remove()
  }
}

export function LoadErrorScreen() {
  const err = ccu.loadError
  const [steps, setSteps] = useState<Step[]>([])
  const [busy, setBusy] = useState(false)
  return (
    <div style={{ height: '100%', overflowY: 'auto', padding: 'calc(var(--safe-top) + 30px) 20px calc(var(--safe-bottom) + 30px)' }}>
      <div style={{ maxWidth: 520, margin: '0 auto' }}>
        <div style={{ textAlign: 'center', marginBottom: 22 }}>
          <span className="row-icon" style={{ width: 64, height: 64, borderRadius: 32, background: 'var(--orange)', margin: '0 auto 14px' }}><Icon name="warn" size={34} /></span>
          <h1 className="t-title1" style={{ margin: 0 }}>Laden fehlgeschlagen</h1>
          <div className="t-sub c2" style={{ marginTop: 8, whiteSpace: 'pre-wrap' }}>{err?.message}</div>
        </div>
        <div style={{ display: 'grid', gap: 10 }}>
          <button className="pill-btn tint" style={{ justifyContent: 'center', height: 50, borderRadius: 25 }} onClick={() => ccu.start()}>Erneut versuchen</button>
          <button className="pill-btn glass" style={{ justifyContent: 'center', height: 50, borderRadius: 25 }} disabled={busy}
            onClick={async () => { setBusy(true); await runDiagnosis(setSteps); setBusy(false) }}>{busy ? <Spinner /> : 'Diagnose starten'}</button>
          <button className="pill-btn" style={{ justifyContent: 'center', height: 44, color: 'var(--red)' }} onClick={() => ccu.logout()}>Abmelden</button>
        </div>
        {steps.length > 0 && (
          <div className="list glass-thin" style={{ marginTop: 22 }}>
            {steps.map((s, i) => (
              <div key={i} className="row icon-row">
                <span className="row-icon" style={{ background: s.ok ? 'var(--green)' : 'var(--red)' }}><Icon name={s.ok ? 'check' : 'warn'} /></span>
                <span className="grow"><div>{s.name}</div><div className="t-foot c2" style={{ whiteSpace: 'pre-wrap', userSelect: 'text', WebkitUserSelect: 'text' }}>{s.detail}</div></span>
              </div>
            ))}
          </div>
        )}
        {steps.length > 0 && !busy && (
          <button className="pill-btn glass" style={{ margin: '14px auto 0', display: 'flex' }} onClick={() => copy(report(steps))}><Icon name="list" size={18} /> Bericht kopieren</button>
        )}
      </div>
    </div>
  )
}
