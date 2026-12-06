import { session } from '../api/storage'
import { useState } from 'react'
import { useSnapshot, useSysvarValue, useVersion } from '../model/store'
import type { RawProgram, RawSysvar } from '../model/types'
import { tr } from '../model/i18n'
import { fixUnit, fmtNumber, fmtTime, fmtRelative } from '../model/kinds'
import { ccu } from '../api/ccu'
import { Empty, List, Row, Screen, Section, Segmented, Stepper, Switch } from '../ui/kit'
import { Icon } from '../ui/icons'
import { useNav } from '../ui/nav'
import { useConfirm, useSheet, SheetHeader } from '../ui/sheet'
import { haptic } from '../ui/physics'
import { ProgramEditorScreen, actionText, condText } from './ProgramEditor'
import type { PProgram } from '../api/programs'
import { useEffect } from 'react'
import { toast, toastError } from '../ui/toast'

const run = async (p: Promise<unknown>, ok?: string) => { try { await p; if (ok) toast(ok) } catch (e) { toastError(e) } }

export function AutomationScreen() {
  const [seg, setSeg] = useState<'prg' | 'sv'>(() => (session.getItem('glassdesign.autoseg') as 'prg' | 'sv') || 'prg')
  const sheet = useSheet()
  const nav = useNav()
  return (
    <Screen title="Automation" right={seg === 'sv' ? (
      <button className="circle-btn glass" aria-label="Systemvariable anlegen" onClick={() => sheet.open((c) => <CreateSysvar close={c} />)}><Icon name="plus" size={22} /></button>
    ) : (
      <button className="circle-btn glass" aria-label="Programm anlegen" onClick={() => nav.push(<ProgramEditorScreen id={0} />)}><Icon name="plus" size={22} /></button>
    )}>
      <div style={{ marginBottom: 18 }}>
        <Segmented value={seg} onChange={(v) => { setSeg(v); session.setItem('glassdesign.autoseg', v) }} options={[{ value: 'prg', label: 'Programme' }, { value: 'sv', label: 'Systemvariablen' }]} />
      </div>
      {seg === 'prg' ? <Programs /> : <Sysvars />}
    </Screen>
  )
}

function Programs() {
  const snap = useSnapshot()
  const nav = useNav()
  const [showHidden, setShowHidden] = useState(false)
  const list = snap.programs.filter((p) => !p.in && (showHidden || p.vis)).sort((a, b) => a.n.localeCompare(b.n, 'de'))
  const hidden = snap.programs.filter((p) => !p.in && !p.vis).length
  if (!snap.programs.filter((p) => !p.in).length) return <Empty icon="automation" title="Keine Programme" text="Lege mit + dein erstes Wenn-Dann-Programm an." />
  return (
    <>
      <Section footer="Tippe auf ▶︎, um ein Programm sofort auszuführen. Der Schalter aktiviert oder deaktiviert die automatische Ausführung.">
        <List>
          {list.map((p) => <ProgramRow key={p.id} p={p} onOpen={() => nav.push(<ProgramScreen id={p.id} />)} />)}
        </List>
      </Section>
      {hidden > 0 && <button className="pill-btn" style={{ margin: '0 auto', display: 'flex', color: 'var(--blue)' }} onClick={() => setShowHidden(!showHidden)}>{showHidden ? 'Versteckte ausblenden' : `${hidden} versteckte anzeigen`}</button>}
    </>
  )
}

function ProgramRow({ p, onOpen }: { p: RawProgram; onOpen: () => void }) {
  return (
    <Row title={p.n} subtitle={p.lt ? `Zuletzt: ${fmtRelative(p.lt)}` : 'Noch nie ausgeführt'} onClick={onOpen}
      right={
        <span style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
          <button className="round-btn" style={{ width: 36, height: 36, background: 'var(--blue)', color: '#fff' }} aria-label={`${p.n} ausführen`}
            onClick={(e) => { e.stopPropagation(); haptic('medium'); run(ccu.runProgram(p.id), `„${p.n}“ ausgeführt`) }}>
            <Icon name="play" size={16} />
          </button>
          <Switch on={p.a} label="Aktiv" onChange={(v) => run(ccu.programActive(p.id, v))} />
        </span>
      } />
  )
}

export function ProgramScreen({ id }: { id: number }) {
  const snap = useSnapshot()
  const nav = useNav()
  const confirm = useConfirm()
  const p = snap.programs.find((x) => x.id === id)
  const [tree, setTree] = useState<PProgram | null>(null)
  useEffect(() => { ccu.readProgram(id).then(setTree).catch(() => setTree(null)) }, [id, snap.programs])
  if (!p) return <Screen title="Programm"><Empty icon="automation" title="Programm nicht gefunden" /></Screen>
  return (
    <Screen title={p.n} right={<button className="pill-btn glass" onClick={() => nav.push(<ProgramEditorScreen id={p.id} />)}>Bearbeiten</button>}>
      <div style={{ display: 'grid', placeItems: 'center', margin: '6px 0 26px' }}>
        <button className="round-btn tinted" style={{ width: 88, height: 88, borderRadius: 44 }} onClick={() => { haptic('medium'); run(ccu.runProgram(p.id), 'Programm ausgeführt') }} aria-label="Jetzt ausführen">
          <Icon name="play" size={36} />
        </button>
        <div className="t-sub c2" style={{ marginTop: 10 }}>Jetzt ausführen</div>
      </div>
      <Section>
        <List>
          <Row title="Aktiv" subtitle="Automatische Ausführung bei erfüllten Bedingungen" right={<Switch on={p.a} onChange={(v) => run(ccu.programActive(p.id, v))} label="Aktiv" />} />
          <Row title="Zuletzt ausgeführt" detail={fmtTime(p.lt)} />
          {p.i && <Row title="Beschreibung" subtitle={p.i} />}
        </List>
      </Section>
      {tree && tree.rules.map((r, ri) => (
        <Section key={ri} title={ri === 0 ? 'Wenn …' : r.elseif ? 'Sonst wenn …' : 'Sonst …'}>
          <List>
            {(ri === 0 || r.elseif) && r.groups.flatMap((g, gi) => g.s.map((c, ci) => {
              const t = condText(c)
              const op = ci > 0 ? (g.s[0].op === 2 ? 'ODER ' : 'UND ') : gi > 0 ? (g.op === 1 ? 'UND ' : 'ODER ') : ''
              return <Row key={`${gi}-${ci}`} icon={t.icon} iconBg="var(--blue)" title={`${op}${t.title}`} subtitle={t.detail} />
            }))}
            {(ri === 0 || r.elseif) && !r.groups.length && <Row title="Keine Bedingung" subtitle="Läuft nur manuell" />}
            {(r.dest?.a ?? []).map((a, ai) => { const t = actionText(a); return <Row key={`a${ai}`} icon={t.icon} iconBg="var(--green)" title={`Dann: ${t.title}`} subtitle={t.detail} /> })}
          </List>
        </Section>
      ))}
      <Section>
        <List>
          <Row title="Programm löschen" destructive onClick={async () => {
            if (await confirm({ title: `„${p.n}“ löschen?`, message: 'Das Programm wird endgültig entfernt.', confirm: 'Löschen', destructive: true })) {
              await run(ccu.deleteProgram(p.id), 'Programm gelöscht'); nav.pop()
            }
          }} />
        </List>
      </Section>
    </Screen>
  )
}

const visibleSysvars = (list: RawSysvar[]) => list.filter((s) => !s.in && s.vis && s.n !== '${sysVarAlarmMessages}' && s.n !== '${sysVarServiceMessages}')

function Sysvars() {
  const snap = useSnapshot()
  const nav = useNav()
  const list = visibleSysvars(snap.sysvars).sort((a, b) => tr(a.n).localeCompare(tr(b.n), 'de'))
  if (!list.length) return <Empty icon="variable" title="Keine Systemvariablen" text="Lege mit + eine neue Variable an." />
  return (
    <Section>
      <List>{list.map((s) => <SysvarRow key={s.id} sv={s} onOpen={() => nav.push(<SysvarScreen id={s.id} />)} />)}</List>
    </Section>
  )
}

export function sysvarText(sv: RawSysvar, v: unknown): string {
  if (v === null || v === undefined || v === '') return '–'
  if (sv.t === 2) return tr(v === true ? sv.n1 || 'wahr' : sv.n0 || 'falsch') || (v ? 'wahr' : 'falsch')
  if (sv.s === 29) return (sv.l ?? '').split(';')[Number(v)] ?? String(v)
  if (typeof v === 'number') return `${fmtNumber(v, Number.isInteger(v) ? 0 : 1)}${sv.u ? ' ' + fixUnit(sv.u) : ''}`
  return String(v)
}

function SysvarRow({ sv, onOpen }: { sv: RawSysvar; onOpen: () => void }) {
  useVersion()
  const v = useSysvarValue(sv.id)
  const alarm = sv.s === 6
  return (
    <Row title={tr(sv.n)} subtitle={sv.i ? tr(sv.i) : alarm ? 'Alarmvariable' : undefined} onClick={onOpen}
      right={sv.t === 2 && !alarm
        ? <Switch on={v === true} onChange={(b) => run(ccu.setSysvar(sv.id, b))} label={tr(sv.n)} />
        : <span className="detail" style={{ color: alarm && v === true ? 'var(--red)' : undefined }}>{sysvarText(sv, v)}</span>}
      chevron={!(sv.t === 2 && !alarm)} />
  )
}

export function SysvarScreen({ id }: { id: number }) {
  const snap = useSnapshot()
  const nav = useNav()
  const confirm = useConfirm()
  const sv = snap.sysvars.find((x) => x.id === id)
  const v = useSysvarValue(id)
  const [text, setText] = useState<string | null>(null)
  if (!sv) return <Screen title="Variable"><Empty icon="variable" title="Nicht gefunden" /></Screen>
  const ts = (snap.sysvars.find((x) => x.id === id)?.ts) ?? 0
  return (
    <Screen title={tr(sv.n)}>
      <div className="big-value" style={{ margin: '8px 0 24px', fontSize: '2.4rem' }}>{sysvarText(sv, v)}</div>
      <Section title="Wert ändern">
        <List>
          {sv.t === 2 && (sv.s === 6
            ? <Row title={tr(sv.n1) || 'Ausgelöst'} right={<Switch on={v === true} onChange={(b) => run(ccu.setSysvar(sv.id, b))} label="Wert" />} />
            : [false, true].map((b) => <Row key={String(b)} title={tr(b ? sv.n1 : sv.n0) || (b ? 'wahr' : 'falsch')} onClick={() => run(ccu.setSysvar(sv.id, b))} right={v === b ? <Icon name="check" size={20} style={{ color: 'var(--blue)' }} /> : undefined} />))}
          {sv.s === 29 && (sv.l ?? '').split(';').map((o, i) => (
            <Row key={i} title={o} onClick={() => run(ccu.setSysvar(sv.id, i))} right={Number(v) === i ? <Icon name="check" size={20} style={{ color: 'var(--blue)' }} /> : undefined} />
          ))}
          {(sv.t === 4 || sv.t === 6 || (sv.t === 16 && sv.s !== 29)) && (
            <Row title={`${fmtNumber(Number(v ?? 0), sv.t === 16 ? 0 : 1)} ${fixUnit(sv.u)}`} subtitle={sv.mi !== null && sv.mi !== undefined ? `Bereich ${fmtNumber(sv.mi, 0)} – ${fmtNumber(sv.ma ?? 0, 0)}` : undefined}
              right={<Stepper onMinus={() => run(ccu.setSysvar(sv.id, Math.max(sv.mi ?? -Infinity, Number(v ?? 0) - (sv.t === 16 ? 1 : 0.5))))} onPlus={() => run(ccu.setSysvar(sv.id, Math.min(sv.ma ?? Infinity, Number(v ?? 0) + (sv.t === 16 ? 1 : 0.5))))} />} />
          )}
          {sv.t === 20 && (
            <div className="row">
              <input className="field" value={text ?? String(v ?? '')} onChange={(e) => setText(e.target.value)} placeholder="Text" />
              <button className="pill" onClick={() => { if (text !== null) run(ccu.setSysvar(sv.id, text), 'Gespeichert'); setText(null) }}>Sichern</button>
            </div>
          )}
        </List>
      </Section>
      <Section>
        <List>
          <Row title="Zuletzt geändert" detail={fmtTime(ts)} />
          {sv.i && <Row title="Beschreibung" subtitle={tr(sv.i)} />}
          {sv.s === 6 && v === true && <Row title="Alarm bestätigen" action onClick={() => run(ccu.ackAlarm(sv.id), 'Alarm bestätigt')} />}
        </List>
      </Section>
      {!sv.n.startsWith('${') && (
        <Section>
          <List>
            <Row title="Variable löschen" destructive onClick={async () => {
              if (await confirm({ title: `„${tr(sv.n)}“ löschen?`, message: 'Programme, die diese Variable nutzen, funktionieren danach evtl. nicht mehr.', confirm: 'Löschen', destructive: true })) {
                await run(ccu.deleteSysvar(sv.id), 'Variable gelöscht'); nav.pop()
              }
            }} />
          </List>
        </Section>
      )}
    </Screen>
  )
}

function CreateSysvar({ close }: { close: () => void }) {
  const [name, setName] = useState('')
  const [kind, setKind] = useState<'bool' | 'number' | 'enum' | 'string'>('bool')
  const [n0, setN0] = useState('aus'), [n1, setN1] = useState('an')
  const [min, setMin] = useState('0'), [max, setMax] = useState('100'), [unit, setUnit] = useState('')
  const [list, setList] = useState('')
  const [busy, setBusy] = useState(false)
  const save = async () => {
    if (!name.trim()) return
    setBusy(true)
    try {
      await ccu.createSysvar(name.trim(), kind, { n0, n1, min: Number(min.replace(',', '.')), max: Number(max.replace(',', '.')), unit, list: list.split(/[;\n]/).map((s) => s.trim()).filter(Boolean).join(';') })
      toast('Variable angelegt'); close()
    } catch (e) { toastError(e) } finally { setBusy(false) }
  }
  return (
    <>
      <SheetHeader title="Neue Systemvariable" onClose={close} />
      <div className="sheet-body">
        <Section><List><label className="row"><input className="field" placeholder="Name" value={name} onChange={(e) => setName(e.target.value)} autoFocus /></label></List></Section>
        <div style={{ marginBottom: 18 }}>
          <Segmented value={kind} onChange={setKind} options={[{ value: 'bool', label: 'Logik' }, { value: 'number', label: 'Zahl' }, { value: 'enum', label: 'Liste' }, { value: 'string', label: 'Text' }]} />
        </div>
        <Section>
          <List>
            {kind === 'bool' && <>
              <label className="row"><span style={{ width: 120 }}>Text „falsch“</span><input className="field" value={n0} onChange={(e) => setN0(e.target.value)} /></label>
              <label className="row"><span style={{ width: 120 }}>Text „wahr“</span><input className="field" value={n1} onChange={(e) => setN1(e.target.value)} /></label>
            </>}
            {kind === 'number' && <>
              <label className="row"><span style={{ width: 120 }}>Minimum</span><input className="field" inputMode="decimal" value={min} onChange={(e) => setMin(e.target.value)} /></label>
              <label className="row"><span style={{ width: 120 }}>Maximum</span><input className="field" inputMode="decimal" value={max} onChange={(e) => setMax(e.target.value)} /></label>
              <label className="row"><span style={{ width: 120 }}>Einheit</span><input className="field" value={unit} onChange={(e) => setUnit(e.target.value)} placeholder="z. B. °C" /></label>
            </>}
            {kind === 'enum' && <label className="row"><textarea className="field" rows={4} value={list} onChange={(e) => setList(e.target.value)} placeholder={'Werte, je Zeile einer\nz. B. Normal\nEco\nUrlaub'} /></label>}
            {kind === 'string' && <div className="row c2 t-sub">Speichert beliebigen Text.</div>}
          </List>
        </Section>
        <button className="pill-btn tint" disabled={busy || !name.trim()} onClick={save} style={{ width: '100%', justifyContent: 'center', height: 52, borderRadius: 26, opacity: name.trim() ? 1 : 0.5 }}>Anlegen</button>
      </div>
    </>
  )
}
