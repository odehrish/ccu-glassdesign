import { useEffect, useMemo, useState } from 'react'
import { ccu } from '../api/ccu'
import { DELAY, LVT, PARAM, emptyProgram, secondsToDelay, delayToSeconds, today, type PAction, type PCond, type PProgram, type PRule, type TimeModule } from '../api/programs'
import { store, useSnapshot } from '../model/store'
import type { Channel, RawDatapoint, RawSysvar } from '../model/types'
import { enumLabel, paramLabel, tr } from '../model/i18n'
import { displayName, enumList, fixUnit, fmtNumber, isEnum, isFloat, kindOf } from '../model/kinds'
import { isCentral, tileWorthy } from './common'
import { Empty, List, Row, Screen, Section, Segmented, Spinner, Switch } from '../ui/kit'
import { Icon } from '../ui/icons'
import { useNav } from '../ui/nav'
import { SheetHeader, useConfirm, useSheet } from '../ui/sheet'
import { toast, toastError } from '../ui/toast'

const WD = ['Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa', 'So']
const CT_LABEL: Record<number, string> = { 5: 'gleich', 6: 'im Bereich', 7: 'außerhalb', 8: 'größer als', 9: 'größer oder gleich', 10: 'kleiner als', 11: 'kleiner oder gleich' }
const TRIGGER_LABEL: Record<number, string> = { 4: 'bei Änderung', 13: 'bei Aktualisierung', 15: 'nur prüfen' }

const dpInfo = (id: string | number) => store.snap.dps.get(Number(id))
const svInfo = (id: string | number) => store.snap.sysvars.find((s) => s.id === Number(id))
const isPct = (dp: { u?: string }) => fixUnit(dp.u) === '100%'
const shortTime = (t: string) => t.slice(0, 5)

function boolText(dp: RawDatapoint | undefined, v: boolean): string {
  const k = dp?.k ?? ''
  if (k === 'STATE') return v ? 'Ein / Offen' : 'Aus / Geschlossen'
  if (k === 'MOTION') return v ? 'Bewegung' : 'Keine Bewegung'
  if (k.startsWith('PRESS_')) return k === 'PRESS_LONG' ? 'Tastendruck lang' : 'Tastendruck kurz'
  return v ? 'Ja' : 'Nein'
}

function valueText(dp: RawDatapoint | undefined, raw: string, sv?: RawSysvar): string {
  const vt = dp?.t ?? sv?.t ?? 0
  if (vt === 2) {
    const b = raw === 'true' || raw === '1'
    if (sv) return tr(b ? sv.n1 || 'wahr' : sv.n0 || 'falsch')
    return boolText(dp, b)
  }
  const list = dp && isEnum(dp) ? enumList(dp) : sv?.s === 29 ? (sv.l ?? '').split(';') : null
  if (list) return enumLabel(list[Number(raw)] ?? raw)
  if (vt === 20) return `„${raw}“`
  const n = Number(raw)
  if (dp && isPct(dp)) return `${Math.round(n * 100)} %`
  const u = fixUnit(dp?.u ?? sv?.u ?? '')
  return `${fmtNumber(n, Number.isInteger(n) ? 0 : 1)}${u ? ' ' + u : ''}`
}

export function timeText(tm: TimeModule): string {
  let when = ''
  if (tm.type === 9) when = tm.wd === 31 ? 'werktags' : tm.wd === 96 ? 'am Wochenende' : 'täglich'
  else if (tm.type === 5) when = WD.filter((_, i) => tm.wd & (1 << i)).join(', ') || 'wöchentlich'
  else if (tm.type === 8) when = `einmalig am ${tm.begin.split('-').reverse().join('.')}`
  else if (tm.type === 4) when = tm.period % 3600 === 0 ? `alle ${tm.period / 3600} Std.` : tm.period % 60 === 0 ? `alle ${tm.period / 60} Min.` : `alle ${tm.period} s`
  else if (tm.type === 6) when = 'monatlich'
  else if (tm.type === 7) when = 'jährlich'
  if (tm.type === 4) return when
  if (tm.sot === 3) return `${when} tagsüber`
  if (tm.sot === 6) return `${when} nachts`
  if (tm.dur > 0) {
    const [h, m] = tm.time.split(':').map(Number)
    const end = (h * 3600 + m * 60 + tm.dur) % 86400
    return `${when} von ${shortTime(tm.time)} bis ${String(Math.floor(end / 3600)).padStart(2, '0')}:${String(Math.floor((end % 3600) / 60)).padStart(2, '0')}`
  }
  if (tm.time.startsWith('00:00') && tm.dur === 0 && tm.type !== 8) return `${when} ganztägig`
  return `${when} um ${shortTime(tm.time)} Uhr`
}

export function condText(c: PCond): { title: string; detail: string; icon: string; ok: boolean } {
  if (c.lvt === LVT.time && c.tm) return { title: 'Zeit', detail: `${timeText(c.tm)} · ${c.ct2 === 15 ? 'nur prüfen' : 'zu den Zeitpunkten'}`, icon: 'automation', ok: true }
  if (c.lvt === LVT.device) {
    const d = dpInfo(c.lv)
    if (!d) return { title: 'Gerät fehlt', detail: 'Datenpunkt nicht gefunden', icon: 'warn', ok: false }
    const cmp = [1].includes(c.ct) || d.dp.t === 2 || isEnum(d.dp) ? valueText(d.dp, c.rv1) : [6, 7].includes(c.ct) ? `${CT_LABEL[c.ct]} ${valueText(d.dp, c.rv1)} – ${valueText(d.dp, c.rv2)}` : `${CT_LABEL[c.ct] ?? '='} ${valueText(d.dp, c.rv1)}`
    return { title: displayName(d.ch), detail: `${paramLabel(d.dp.k)}: ${cmp}${d.dp.s === 28 ? '' : ` · ${TRIGGER_LABEL[c.ct2] ?? ''}`}`, icon: 'cube', ok: true }
  }
  if (c.lvt === LVT.sysvar) {
    const sv = svInfo(c.lv)
    if (!sv) return { title: 'Systemvariable fehlt', detail: '', icon: 'warn', ok: false }
    const cmp = sv.t === 2 || sv.s === 29 || sv.t === 20 ? valueText(undefined, c.rv1, sv) : [6, 7].includes(c.ct) ? `${CT_LABEL[c.ct]} ${valueText(undefined, c.rv1, sv)} – ${valueText(undefined, c.rv2, sv)}` : `${CT_LABEL[c.ct] ?? '='} ${valueText(undefined, c.rv1, sv)}`
    return { title: tr(sv.n), detail: `${cmp} · ${TRIGGER_LABEL[c.ct2] ?? ''}`, icon: 'variable', ok: true }
  }
  return { title: 'Sonderbedingung', detail: 'wird unverändert übernommen', icon: 'info', ok: true }
}

export function actionText(a: PAction): { title: string; detail: string; icon: string } {
  const delay = a.vpt === DELAY && a.vp ? ` · nach ${fmtDelay(delayToSeconds(a.vp))}` : ' · sofort'
  if (a.p === PARAM.script) return { title: 'Skript', detail: a.v.split('\n')[0].slice(0, 60) + delay, icon: 'list' }
  if (a.p === PARAM.sysvar) {
    const sv = svInfo(a.dp)
    return { title: sv ? tr(sv.n) : 'Systemvariable fehlt', detail: (sv ? `→ ${valueText(undefined, a.v, sv)}` : '') + delay, icon: 'variable' }
  }
  const d = dpInfo(a.dp)
  if (!d) return { title: 'Gerät fehlt', detail: 'Datenpunkt nicht gefunden', icon: 'warn' }
  const v = d.dp.s === 28 ? 'auslösen' : `→ ${valueText(d.dp, a.v)}`
  return { title: displayName(d.ch), detail: `${paramLabel(d.dp.k)} ${v}${delay}`, icon: 'cube' }
}

function fmtDelay(s: number) {
  if (s >= 3600 && s % 3600 === 0) return `${s / 3600} Std.`
  if (s >= 60 && s % 60 === 0) return `${s / 60} Min.`
  return `${s} s`
}

export function ProgramEditorScreen({ id }: { id: number }) {
  const nav = useNav()
  const sheet = useSheet()
  const confirm = useConfirm()
  const [p, setP] = useState<PProgram | null>(id ? null : emptyProgram())
  const [orig, setOrig] = useState('')
  const [err, setErr] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)

  useEffect(() => {
    if (!id) { setOrig(JSON.stringify(emptyProgram())); return }
    ccu.readProgram(id).then((x) => { setP(x); setOrig(JSON.stringify(x)) }).catch((e) => setErr(e instanceof Error ? e.message : String(e)))
  }, [id])

  if (err) return <Screen title="Programm"><Empty icon="warn" title="Programm nicht lesbar" text={err} /></Screen>
  if (!p) return <Screen title="Programm"><div style={{ display: 'grid', placeItems: 'center', padding: 60 }}><Spinner /></div></Screen>

  const dirty = JSON.stringify(p) !== orig
  const update = (fn: (x: PProgram) => void) => setP((cur) => { const n = structuredCloneSafe(cur!); fn(n); return n })

  const save = async () => {
    if (!p.n.trim()) return toast('Bitte einen Namen eingeben', 'error')
    setSaving(true)
    try {
      const newId = await ccu.saveProgram(p)
      toast('Programm gespeichert')
      const fresh = await ccu.readProgram(newId)
      setP(fresh); setOrig(JSON.stringify(fresh))
      if (!id) nav.pop()
    } catch (e) { toastError(e) } finally { setSaving(false) }
  }

  const editCond = (ri: number, gi: number, ci: number | null) => {
    const rule = p.rules[ri]
    const cur = ci === null ? null : rule.groups[gi].s[ci]
    sheet.open((close) => (
      <ConditionEditor initial={cur} close={close}
        onDelete={ci === null ? undefined : () => update((x) => { x.rules[ri].groups[gi].s.splice(ci, 1); if (!x.rules[ri].groups[gi].s.length) x.rules[ri].groups.splice(gi, 1) })}
        onSave={(c) => update((x) => {
          if (!x.rules[ri].groups[gi]) x.rules[ri].groups.push({ op: x.rules[ri].groups[0]?.op ?? 2, s: [] })
          const g = x.rules[ri].groups[gi]
          if (ci === null) g.s.push({ ...c, op: g.s[0]?.op ?? 1 })
          else g.s[ci] = { ...c, op: g.s[ci].op }
        })} />
    ))
  }

  const editAction = (ri: number, ai: number | null) => {
    const cur = ai === null ? null : p.rules[ri].dest?.a[ai] ?? null
    sheet.open((close) => (
      <ActionEditor initial={cur} close={close}
        onDelete={ai === null ? undefined : () => update((x) => { x.rules[ri].dest!.a.splice(ai, 1) })}
        onSave={(a) => update((x) => {
          if (!x.rules[ri].dest) x.rules[ri].dest = { brk: false, a: [] }
          if (ai === null) x.rules[ri].dest!.a.push(a)
          else x.rules[ri].dest!.a[ai] = a
        })} />
    ))
  }

  const hasElse = p.rules.length > 1 && !p.rules[p.rules.length - 1].elseif
  return (
    <Screen title={id ? 'Programm bearbeiten' : 'Neues Programm'} large={false}
      right={<button className={'pill-btn ' + (dirty ? 'tint' : 'glass')} disabled={saving || !dirty} onClick={save}>{saving ? <Spinner /> : 'Sichern'}</button>}>
      <div style={{ height: 8 }} />
      <Section>
        <List>
          <label className="row"><span style={{ width: 110 }}>Name</span><input className="field" value={p.n} onChange={(e) => update((x) => { x.n = e.target.value })} /></label>
          <label className="row"><span style={{ width: 110 }}>Beschreibung</span><input className="field" value={p.i} onChange={(e) => update((x) => { x.i = e.target.value })} placeholder="optional" /></label>
          <Row title="Aktiv" right={<Switch on={p.a} onChange={(v) => update((x) => { x.a = v })} label="Aktiv" />} />
          <Row title="Sichtbar" subtitle="In der Programmliste anzeigen" right={<Switch on={p.vis} onChange={(v) => update((x) => { x.vis = v })} label="Sichtbar" />} />
        </List>
      </Section>

      {p.rules.map((rule, ri) => (
        <RuleCard key={ri} rule={rule} index={ri}
          onCond={(gi, ci) => editCond(ri, gi, ci)}
          onAction={(ai) => editAction(ri, ai)}
          onGroupOp={(op) => update((x) => { x.rules[ri].groups.forEach((g) => { g.op = op }) })}
          onCondOp={(gi, op) => update((x) => { x.rules[ri].groups[gi].s.forEach((s) => { s.op = op }) })}
          onBrk={(v) => update((x) => { x.rules[ri].dest = { brk: v, a: x.rules[ri].dest?.a ?? [] } })}
          onRemove={ri > 0 ? async () => { if (await confirm({ title: `${rule.elseif ? '„Sonst wenn“' : '„Sonst“'} entfernen?`, confirm: 'Entfernen', destructive: true })) update((x) => { x.rules.splice(ri) }) } : undefined}
        />
      ))}

      {!hasElse && (
        <div className="pill-row" style={{ justifyContent: 'center', margin: '4px 0 26px' }}>
          <button className="pill glass-thin" onClick={() => update((x) => { x.rules.push({ elseif: true, groups: [], dest: { brk: false, a: [] } }) })}><Icon name="plus" size={16} /> Sonst wenn …</button>
          <button className="pill glass-thin" onClick={() => update((x) => { x.rules.push({ elseif: false, groups: [], dest: { brk: false, a: [] } }) })}><Icon name="plus" size={16} /> Sonst …</button>
        </div>
      )}
    </Screen>
  )
}

function structuredCloneSafe<T>(x: T): T { return JSON.parse(JSON.stringify(x)) }

function RuleCard({ rule, index, onCond, onAction, onGroupOp, onCondOp, onBrk, onRemove }: {
  rule: PRule; index: number; onCond: (gi: number, ci: number | null) => void; onAction: (ai: number | null) => void
  onGroupOp: (op: number) => void; onCondOp: (gi: number, op: number) => void; onBrk: (v: boolean) => void; onRemove?: () => void
}) {
  useSnapshot()
  const title = index === 0 ? 'Wenn …' : rule.elseif ? 'Sonst wenn …' : 'Sonst …'
  const withConds = index === 0 || rule.elseif
  const opPill = (op: number, onToggle: () => void) => (
    <div style={{ display: 'flex', justifyContent: 'center', margin: '6px 0' }}>
      <button className="pill" style={{ background: op === 2 ? 'var(--orange)' : 'var(--indigo)', color: '#fff', height: 26, fontSize: '0.72rem' }} onClick={onToggle}>{op === 2 ? 'ODER' : 'UND'}</button>
    </div>
  )
  return (
    <section className="section">
      <div className="section-head">
        <h2 className="t-title3" style={{ color: index === 0 ? 'var(--blue)' : 'var(--purple)' }}>{title}</h2>
        {onRemove && <button onClick={onRemove} style={{ color: 'var(--red)' }}>Entfernen</button>}
      </div>
      {withConds && (
        <>
          {rule.groups.map((g, gi) => (
            <div key={gi}>
              {gi > 0 && opPill(g.op || 2, () => onGroupOp((g.op || 2) === 2 ? 1 : 2))}
              <List>
                {g.s.map((c, ci) => {
                  const t = condText(c)
                  return (
                    <div key={ci}>
                      {ci > 0 && <div style={{ padding: '0 16px' }}>{opPill(g.s[0].op || 1, () => onCondOp(gi, (g.s[0].op || 1) === 1 ? 2 : 1))}</div>}
                      <Row icon={t.icon} iconBg={t.ok ? 'var(--blue)' : 'var(--red)'} title={t.title} subtitle={t.detail} chevron onClick={() => onCond(gi, ci)} />
                    </div>
                  )
                })}
                <Row title="Bedingung hinzufügen" action onClick={() => onCond(gi, null)} />
              </List>
            </div>
          ))}
          {rule.groups.length === 0 && <List><Row title="Bedingung hinzufügen" subtitle="Ohne Bedingung läuft das Programm nur manuell" action onClick={() => onCond(0, null)} /></List>}
          {rule.groups.length > 0 && (
            <button className="pill" style={{ margin: '10px auto 0', display: 'flex' }} onClick={() => onCond(rule.groups.length, null)}>
              <Icon name="plus" size={14} /> Weitere Bedingungsgruppe ({(rule.groups[0].op || 2) === 2 ? 'ODER' : 'UND'})
            </button>
          )}
          <div className="section-head" style={{ marginTop: 18 }}><h2 className="t-headline">Dann …</h2></div>
        </>
      )}
      <List>
        {(rule.dest?.a ?? []).map((a, ai) => {
          const t = actionText(a)
          return <Row key={ai} icon={t.icon} iconBg="var(--green)" title={t.title} subtitle={t.detail} chevron onClick={() => onAction(ai)} />
        })}
        <Row title="Aktion hinzufügen" action onClick={() => onAction(null)} />
        {(rule.dest?.a ?? []).some((a) => a.vpt === DELAY) && (
          <Row title="Verzögerung neu starten" subtitle="Erneutes Auslösen bricht laufende Verzögerungen ab"
            right={<Switch on={!!rule.dest?.brk} onChange={onBrk} label="Verzögerungen beenden" />} />
        )}
      </List>
    </section>
  )
}

function ChannelPick({ mode, onPick }: { mode: 'read' | 'write'; onPick: (ch: Channel) => void }) {
  const snap = useSnapshot()
  const [q, setQ] = useState('')
  const [all, setAll] = useState(false)
  const list = useMemo(() => [...snap.channels.values()]
    .filter((c) => c.device.r && kindOf(c) !== 'maintenance' && c.dp.some((d) => (mode === 'read' ? d.o & 5 : d.o & 2)))
    .filter((c) => all || tileWorthy(c) || (kindOf(c) === 'key' && !isCentral(c)))
    .filter((c) => !q || [displayName(c), c.n, c.device.n].some((x) => x.toLowerCase().includes(q.toLowerCase())))
    .sort((a, b) => displayName(a).localeCompare(displayName(b), 'de')), [snap.channels, q, mode, all])
  return (
    <>
      <div className="search" style={{ marginBottom: 12 }}><Icon name="search" size={18} /><input placeholder="Kanal suchen" value={q} onChange={(e) => setQ(e.target.value)} /></div>
      <List>
        {list.slice(0, 150).map((c) => (
          <Row key={c.id} title={displayName(c)} subtitle={`${c.rooms.map((r) => tr(snap.rooms.find((x) => x.id === r)?.n)).join(', ') || c.device.t} · ${c.a}`} chevron onClick={() => onPick(c)} />
        ))}
      </List>
      {!q && <button className="pill" style={{ margin: '12px auto 0', display: 'flex' }} onClick={() => setAll(!all)}>{all ? 'Nur Hauptkanäle' : 'Alle Kanäle anzeigen (auch interne)'}</button>}
    </>
  )
}

function SysvarPick({ onPick }: { onPick: (sv: RawSysvar) => void }) {
  const snap = useSnapshot()
  const list = snap.sysvars.filter((s) => !s.in && s.n !== '${sysVarAlarmMessages}' && s.n !== '${sysVarServiceMessages}').sort((a, b) => tr(a.n).localeCompare(tr(b.n), 'de'))
  return <List>{list.map((s) => <Row key={s.id} title={tr(s.n)} subtitle={s.t === 2 ? 'Logik' : s.s === 29 ? 'Werteliste' : s.t === 20 ? 'Text' : 'Zahl'} chevron onClick={() => onPick(s)} />)}</List>
}

function ValueInput({ dp, sv, value, onChange, numericCompare, ct, setCt, value2, setValue2 }: {
  dp?: RawDatapoint; sv?: RawSysvar; value: string; onChange: (v: string) => void
  numericCompare?: boolean; ct?: number; setCt?: (n: number) => void; value2?: string; setValue2?: (v: string) => void
}) {
  const vt = dp?.t ?? sv?.t ?? 0
  if (dp?.s === 28) return <div className="t-sub c2">Wird ausgelöst ({paramLabel(dp.k)})</div>
  if (vt === 2) {
    const b = value === 'true' || value === '1'
    return <Segmented value={b ? 'y' : 'n'} onChange={(v) => onChange(v === 'y' ? 'true' : 'false')}
      options={[{ value: 'y', label: sv ? tr(sv.n1 || 'wahr') : boolText(dp, true) }, { value: 'n', label: sv ? tr(sv.n0 || 'falsch') : boolText(dp, false) }]} />
  }
  const list = dp && isEnum(dp) ? enumList(dp) : sv?.s === 29 ? (sv.l ?? '').split(';') : null
  if (list) {
    return <List>{list.map((o, i) => <Row key={i} title={dp ? enumLabel(o) : o} onClick={() => onChange(String(i))} right={String(i) === value ? <Icon name="check" size={20} style={{ color: 'var(--blue)' }} /> : undefined} />)}</List>
  }
  if (vt === 20) return <List><label className="row"><input className="field" value={value} onChange={(e) => onChange(e.target.value)} placeholder="Text" /></label></List>
  const pct = dp ? isPct(dp) : false
  const unit = pct ? '%' : fixUnit(dp?.u ?? sv?.u ?? '')
  const show = (v: string) => (v === '' ? '' : pct ? String(Math.round(Number(v) * 100)) : String(Number(v)))
  const parse = (s: string) => { const n = Number(s.replace(',', '.')); return Number.isFinite(n) ? String(pct ? n / 100 : n) : '0' }
  return (
    <>
      {numericCompare && setCt && (
        <List>
          {[5, 8, 9, 10, 11, 6].map((c) => <Row key={c} title={CT_LABEL[c]} onClick={() => setCt(c)} right={ct === c ? <Icon name="check" size={20} style={{ color: 'var(--blue)' }} /> : undefined} />)}
        </List>
      )}
      <div style={{ height: numericCompare ? 12 : 0 }} />
      <List>
        <label className="row"><span style={{ width: 110 }}>{ct === 6 ? 'von' : 'Wert'}</span><input className="field num" inputMode="decimal" defaultValue={show(value)} onChange={(e) => onChange(parse(e.target.value))} /><span className="c2">{unit}</span></label>
        {ct === 6 && setValue2 && (
          <label className="row"><span style={{ width: 110 }}>bis kleiner</span><input className="field num" inputMode="decimal" defaultValue={show(value2 ?? '')} onChange={(e) => setValue2(parse(e.target.value))} /><span className="c2">{unit}</span></label>
        )}
      </List>
      {isFloat({ t: vt }) && <div className="t-foot c2" style={{ padding: '6px 16px' }}>Kommazahlen mit Komma oder Punkt.</div>}
    </>
  )
}

function ConditionEditor({ initial, close, onSave, onDelete }: { initial: PCond | null; close: () => void; onSave: (c: PCond) => void; onDelete?: () => void }) {
  const base: PCond = initial ?? { op: 1, lvt: LVT.device, lv: '', cc: 0, ct: 1, ct2: 4, rv1t: 0, rv2t: 0, rv1: 'true', rv2: '' }
  const [c, setC] = useState<PCond>(base)
  const [step, setStep] = useState<'main' | 'channel' | 'sysvar'>(initial ? 'main' : 'channel')
  const kind: 'device' | 'sysvar' | 'time' | 'other' = c.lvt === LVT.device ? 'device' : c.lvt === LVT.sysvar ? 'sysvar' : c.lvt === LVT.time ? 'time' : 'other'
  const d = kind === 'device' ? dpInfo(c.lv) : undefined
  const sv = kind === 'sysvar' ? svInfo(c.lv) : undefined
  const set = (p: Partial<PCond>) => setC((x) => ({ ...x, ...p }))

  const pickChannel = (ch: Channel) => {
    const pref = ['STATE', 'MOTION', 'PRESENCE_DETECTION_STATE', 'PRESS_SHORT', 'LEVEL', 'ACTUAL_TEMPERATURE', 'SMOKE_DETECTOR_ALARM_STATUS', 'WATERLEVEL_DETECTED']
    const dp = pref.map((k) => ch.dp.find((x) => x.o & 5 && x.k === k)).find(Boolean) ?? ch.dp.find((x) => x.o & 5)
    if (!dp) return
    set({ lvt: LVT.device, lv: String(dp.id), cc: ch.id, ...defaultsFor(dp) })
    setStep('main')
  }
  const pickSysvar = (s: RawSysvar) => {
    set({ lvt: LVT.sysvar, lv: String(s.id), cc: 65535, ct: s.t === 2 || s.s === 29 || s.t === 20 ? 1 : 5, rv1: s.t === 2 ? 'true' : '0', rv2: '', ct2: 4 })
    setStep('main')
  }
  const valid = kind === 'time' ? !!c.tm : kind === 'other' ? true : kind === 'device' ? !!d : !!sv

  return (
    <>
      <SheetHeader title={initial ? 'Bedingung' : 'Neue Bedingung'} onClose={close}
        right={step === 'main' ? <button className="pill-btn tint" style={{ height: 36 }} disabled={!valid} onClick={() => { onSave(c); close() }} data-nodrag>Fertig</button> : undefined} />
      <div className="sheet-body">
        {step === 'main' && kind !== 'other' && (
          <div style={{ marginBottom: 16 }}>
            <Segmented value={kind} onChange={(k) => {
              if (k === 'time') set({ lvt: LVT.time, ct2: 13, tm: c.tm ?? { id: 0, type: 9, time: '07:00:00', dur: 0, wd: 0, period: 0, rep: 0, cnt: 0, begin: today(), end: '1970-01-01', sot: 0 } })
              else if (k === 'device') setStep('channel')
              else setStep('sysvar')
            }} options={[{ value: 'device', label: 'Gerät' }, { value: 'sysvar', label: 'Variable' }, { value: 'time', label: 'Zeit' }]} />
          </div>
        )}
        {step === 'channel' && <ChannelPick mode="read" onPick={pickChannel} />}
        {step === 'sysvar' && <SysvarPick onPick={pickSysvar} />}
        {step === 'main' && kind === 'device' && d && (
          <>
            <Section><List><Row title={displayName(d.ch)} subtitle={d.ch.device.n} detail="Ändern" onClick={() => setStep('channel')} /></List></Section>
            <Section title="Wert">
              <List>
                {d.ch.dp.filter((x) => x.o & 5).map((x) => (
                  <Row key={x.id} title={paramLabel(x.k)} onClick={() => set({ lv: String(x.id), ...defaultsFor(x) })} right={String(x.id) === c.lv ? <Icon name="check" size={20} style={{ color: 'var(--blue)' }} /> : undefined} />
                ))}
              </List>
            </Section>
            <Section title={d.dp.s === 28 ? undefined : 'Bedingung'}>
              <ValueInput dp={d.dp} value={c.rv1} onChange={(v) => set({ rv1: v })} numericCompare={d.dp.t !== 2 && !isEnum(d.dp) && d.dp.t !== 20}
                ct={c.ct} setCt={(n) => set({ ct: n })} value2={c.rv2} setValue2={(v) => set({ rv2: v })} />
            </Section>
            {d.dp.s !== 28 && <TriggerPick value={c.ct2} onChange={(v) => set({ ct2: v })} />}
          </>
        )}
        {step === 'main' && kind === 'sysvar' && sv && (
          <>
            <Section><List><Row title={tr(sv.n)} subtitle="Systemvariable" detail="Ändern" onClick={() => setStep('sysvar')} /></List></Section>
            <Section title="Bedingung">
              <ValueInput sv={sv} value={c.rv1} onChange={(v) => set({ rv1: v })} numericCompare={sv.t !== 2 && sv.s !== 29 && sv.t !== 20}
                ct={c.ct} setCt={(n) => set({ ct: n })} value2={c.rv2} setValue2={(v) => set({ rv2: v })} />
            </Section>
            <TriggerPick value={c.ct2} onChange={(v) => set({ ct2: v })} />
          </>
        )}
        {step === 'main' && kind === 'time' && c.tm && (
          <>
            <TimeEditor tm={c.tm} onChange={(tm) => set({ tm })} />
            <Section title="Auslöser">
              <Segmented value={c.ct2 === 15 ? 15 : 13} onChange={(v) => set({ ct2: v })} options={[{ value: 13, label: 'Zu den Zeitpunkten' }, { value: 15, label: 'Nur prüfen' }]} />
            </Section>
          </>
        )}
        {step === 'main' && kind === 'other' && <Empty icon="info" title="Sonderbedingung" text="Diese Bedingung wurde in der klassischen Oberfläche angelegt und bleibt unverändert erhalten." />}
        {step === 'main' && onDelete && <List><Row title="Bedingung löschen" destructive onClick={() => { onDelete(); close() }} /></List>}
      </div>
    </>
  )
}

function defaultsFor(dp: RawDatapoint): Partial<PCond> {
  if (dp.s === 28) return { ct: 1, rv1: 'true', rv2: '', ct2: 13 }
  if (dp.t === 2) return { ct: 1, rv1: 'true', rv2: '', ct2: 4 }
  if (isEnum(dp)) return { ct: 1, rv1: '1', rv2: '', ct2: 4 }
  if (dp.t === 20) return { ct: 1, rv1: '', rv2: '', ct2: 4 }
  return { ct: 8, rv1: String(dp.mi ?? 0), rv2: String(dp.ma ?? 0), ct2: 4 }
}

function TriggerPick({ value, onChange }: { value: number; onChange: (v: number) => void }) {
  return (
    <Section title="Auslöser" footer="„Bei Änderung“ startet nur, wenn sich der Wert ändert. „Bei Aktualisierung“ startet bei jeder Meldung. „Nur prüfen“ startet nie, sondern prüft nur.">
      <Segmented value={[4, 13, 15].includes(value) ? value : 4} onChange={onChange} options={[{ value: 4, label: 'Änderung' }, { value: 13, label: 'Aktualisierung' }, { value: 15, label: 'Nur prüfen' }]} />
    </Section>
  )
}

function TimeEditor({ tm, onChange }: { tm: TimeModule; onChange: (tm: TimeModule) => void }) {
  const pattern = tm.type === 4 ? 'periodic' : tm.type === 8 ? 'once' : tm.type === 5 ? 'weekly' : 'daily'
  const mode = tm.sot === 3 ? 'day' : tm.sot === 6 ? 'night' : tm.dur > 0 ? 'range' : 'point'
  const set = (p: Partial<TimeModule>) => onChange({ ...tm, ...p })
  const [h, m] = tm.time.split(':').map(Number)
  const endSec = (h * 3600 + m * 60 + tm.dur) % 86400
  const endStr = `${String(Math.floor(endSec / 3600)).padStart(2, '0')}:${String(Math.floor((endSec % 3600) / 60)).padStart(2, '0')}`
  const setRange = (start: string, end: string) => {
    const [sh, sm] = start.split(':').map(Number), [eh, em] = end.split(':').map(Number)
    const s = sh * 3600 + sm * 60, e = eh * 3600 + em * 60
    set({ time: `${start}:00`, dur: e > s ? e - s : 86400 + e - s, sot: 0 })
  }
  return (
    <>
      <Section title="Wiederholung">
        <Segmented value={pattern} onChange={(v) => {
          if (v === 'daily') set({ type: 9, wd: 0 })
          if (v === 'weekly') set({ type: 5, wd: tm.wd || 31 })
          if (v === 'once') set({ type: 8, wd: 0 })
          if (v === 'periodic') set({ type: 4, period: tm.period || 900, dur: 0, sot: 0 })
        }} options={[{ value: 'daily', label: 'Täglich' }, { value: 'weekly', label: 'Wochentage' }, { value: 'once', label: 'Einmal' }, { value: 'periodic', label: 'Intervall' }]} />
        {pattern === 'daily' && (
          <div className="pill-row" style={{ marginTop: 10 }}>
            {[[0, 'Jeden Tag'], [31, 'Werktags'], [96, 'Wochenende']].map(([v, l]) => <button key={v} className={'pill' + (tm.wd === v ? ' sel' : '')} onClick={() => set({ wd: Number(v) })}>{l}</button>)}
          </div>
        )}
        {pattern === 'weekly' && (
          <div className="pill-row" style={{ marginTop: 10 }}>
            {WD.map((d, i) => <button key={d} className={'pill' + (tm.wd & (1 << i) ? ' sel' : '')} style={{ minWidth: 44, justifyContent: 'center' }} onClick={() => set({ wd: tm.wd ^ (1 << i) })}>{d}</button>)}
          </div>
        )}
        {pattern === 'once' && <List><label className="row"><span style={{ width: 110 }}>Datum</span><input className="field" type="date" value={tm.begin} onChange={(e) => set({ begin: e.target.value })} /></label></List>}
        {pattern === 'periodic' && (
          <List><label className="row"><span style={{ width: 110 }}>Alle</span><input className="field num" inputMode="numeric" defaultValue={Math.round(tm.period / 60)} onChange={(e) => set({ period: Math.max(1, Number(e.target.value) || 1) * 60 })} /><span className="c2">Minuten</span></label></List>
        )}
      </Section>
      {pattern !== 'periodic' && (
        <Section title="Zeit">
          <Segmented value={mode} onChange={(v) => {
            if (v === 'point') set({ dur: 0, sot: 0 })
            if (v === 'range') set({ dur: tm.dur || 3600, sot: 0 })
            if (v === 'day') set({ sot: 3, dur: 0, time: '00:00:00' })
            if (v === 'night') set({ sot: 6, dur: 0, time: '00:00:00' })
          }} options={[{ value: 'point', label: 'Uhrzeit' }, { value: 'range', label: 'Zeitraum' }, { value: 'day', label: 'Tagsüber' }, { value: 'night', label: 'Nachts' }]} />
          {(mode === 'point' || mode === 'range') && (
            <List>
              <label className="row"><span style={{ width: 110 }}>{mode === 'range' ? 'von' : 'um'}</span><input className="field" type="time" value={shortTime(tm.time)} onChange={(e) => mode === 'range' ? setRange(e.target.value, endStr) : set({ time: `${e.target.value}:00` })} /></label>
              {mode === 'range' && <label className="row"><span style={{ width: 110 }}>bis</span><input className="field" type="time" value={endStr} onChange={(e) => setRange(shortTime(tm.time), e.target.value)} /></label>}
            </List>
          )}
          {(mode === 'day' || mode === 'night') && <div className="t-foot c2" style={{ padding: '6px 16px' }}>Nach Sonnenauf- bzw. -untergang am Standort der Zentrale.</div>}
        </Section>
      )}
      <Section title="Gültig ab"><List><label className="row"><input className="field" type="date" value={tm.begin} onChange={(e) => set({ begin: e.target.value })} /></label></List></Section>
    </>
  )
}

function ActionEditor({ initial, close, onSave, onDelete }: { initial: PAction | null; close: () => void; onSave: (a: PAction) => void; onDelete?: () => void }) {
  const [a, setA] = useState<PAction>(initial ?? { p: PARAM.device, ch: 0, dp: 0, vt: 2, vpt: 0, v: 'true', vp: '' })
  const [step, setStep] = useState<'main' | 'channel' | 'sysvar'>(initial ? 'main' : 'channel')
  const set = (p: Partial<PAction>) => setA((x) => ({ ...x, ...p }))
  const d = a.p === PARAM.device ? dpInfo(a.dp) : undefined
  const sv = a.p === PARAM.sysvar ? svInfo(a.dp) : undefined
  const delaySec = a.vpt === DELAY ? delayToSeconds(a.vp) : 0
  const unit = delaySec >= 3600 && delaySec % 3600 === 0 ? 3600 : delaySec >= 60 && delaySec % 60 === 0 ? 60 : delaySec ? 1 : 60

  const pickChannel = (ch: Channel) => {
    const dp = ch.dp.find((x) => x.o & 2 && ['STATE', 'LEVEL', 'SET_POINT_TEMPERATURE', 'SET_TEMPERATURE'].includes(x.k)) ?? ch.dp.find((x) => x.o & 2)
    if (!dp) return
    set({ p: PARAM.device, ch: ch.id, dp: dp.id, vt: dp.t, v: actionDefault(dp) })
    setStep('main')
  }
  const valid = a.p === PARAM.script ? a.v.trim().length > 0 : a.p === PARAM.device ? !!d : !!sv
  return (
    <>
      <SheetHeader title={initial ? 'Aktion' : 'Neue Aktion'} onClose={close}
        right={step === 'main' ? <button className="pill-btn tint" style={{ height: 36 }} disabled={!valid} onClick={() => { onSave(a); close() }} data-nodrag>Fertig</button> : undefined} />
      <div className="sheet-body">
        {step === 'main' && (
          <div style={{ marginBottom: 16 }}>
            <Segmented value={a.p === PARAM.script ? 'script' : a.p === PARAM.sysvar ? 'sysvar' : 'device'} onChange={(k) => {
              if (k === 'device') setStep('channel')
              else if (k === 'sysvar') setStep('sysvar')
              else set({ p: PARAM.script, vt: 20, ch: 65535, dp: 65535, v: a.p === PARAM.script ? a.v : '' })
            }} options={[{ value: 'device', label: 'Gerät' }, { value: 'sysvar', label: 'Variable' }, { value: 'script', label: 'Skript' }]} />
          </div>
        )}
        {step === 'channel' && <ChannelPick mode="write" onPick={pickChannel} />}
        {step === 'sysvar' && <SysvarPick onPick={(s) => { set({ p: PARAM.sysvar, ch: 65535, dp: s.id, vt: s.t, v: s.t === 2 ? 'true' : s.t === 20 ? '' : '0' }); setStep('main') }} />}
        {step === 'main' && a.p === PARAM.device && d && (
          <>
            <Section><List><Row title={displayName(d.ch)} subtitle={d.ch.device.n} detail="Ändern" onClick={() => setStep('channel')} /></List></Section>
            <Section title="Wert setzen">
              <List>
                {d.ch.dp.filter((x) => x.o & 2 && !['ON_TIME', 'RAMP_TIME', 'INSTALL_TEST'].includes(x.k)).map((x) => (
                  <Row key={x.id} title={paramLabel(x.k)} onClick={() => set({ dp: x.id, vt: x.t, v: actionDefault(x) })} right={x.id === a.dp ? <Icon name="check" size={20} style={{ color: 'var(--blue)' }} /> : undefined} />
                ))}
              </List>
            </Section>
            <Section title={d.dp.s === 28 ? undefined : 'auf'}><ValueInput dp={d.dp} value={a.v} onChange={(v) => set({ v })} /></Section>
          </>
        )}
        {step === 'main' && a.p === PARAM.sysvar && sv && (
          <>
            <Section><List><Row title={tr(sv.n)} subtitle="Systemvariable" detail="Ändern" onClick={() => setStep('sysvar')} /></List></Section>
            <Section title="auf"><ValueInput sv={sv} value={a.v} onChange={(v) => set({ v })} /></Section>
          </>
        )}
        {step === 'main' && a.p === PARAM.script && (
          <Section title="HomeMatic-Skript" footer="Wird in der Zentrale ausgeführt. Beispiel: dom.GetObject(&quot;Anwesenheit&quot;).State(true);">
            <List><label className="row"><textarea className="field" rows={8} style={{ fontFamily: 'ui-monospace, Menlo, monospace', fontSize: '0.8rem' }} value={a.v} onChange={(e) => set({ v: e.target.value })} placeholder={'WriteLine("Hallo");'} spellCheck={false} /></label></List>
          </Section>
        )}
        {step === 'main' && (
          <Section title="Zeitpunkt">
            <Segmented value={a.vpt === DELAY ? 'delay' : 'now'} onChange={(v) => set(v === 'now' ? { vpt: 0, vp: '' } : { vpt: DELAY, vp: secondsToDelay(300) })} options={[{ value: 'now', label: 'Sofort' }, { value: 'delay', label: 'Verzögert' }]} />
            {a.vpt === DELAY && (
              <List>
                <label className="row"><span style={{ width: 110 }}>um</span>
                  <input className="field num" inputMode="numeric" defaultValue={Math.round(delaySec / unit)} onChange={(e) => set({ vp: secondsToDelay(Math.max(1, Number(e.target.value) || 1) * unit) })} />
                  <select className="pill" style={{ border: 0 }} value={unit} onChange={(e) => set({ vp: secondsToDelay(Math.max(1, Math.round(delaySec / unit)) * Number(e.target.value)) })}>
                    <option value={1}>Sekunden</option><option value={60}>Minuten</option><option value={3600}>Stunden</option>
                  </select>
                </label>
              </List>
            )}
          </Section>
        )}
        {step === 'main' && onDelete && <List><Row title="Aktion löschen" destructive onClick={() => { onDelete(); close() }} /></List>}
      </div>
    </>
  )
}

function actionDefault(dp: RawDatapoint): string {
  if (dp.t === 2) return 'true'
  if (isEnum(dp)) return '0'
  if (dp.t === 20) return ''
  if (isPct(dp)) return '1'
  return String(dp.mi ?? 0)
}
