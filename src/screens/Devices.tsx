import { useEffect, useState } from 'react'
import { store, useSnapshot, useVersion } from '../model/store'
import type { Channel, Device, ParamDescription } from '../model/types'
import { IFACE_LABEL, deviceTypeName, enumLabel, paramLabel, tr } from '../model/i18n'
import { fixUnit, fmtNumber, kindOf } from '../model/kinds'
import { parseTclList } from '../api/rpc'
import { ccu } from '../api/ccu'
import { Empty, List, Row, Screen, Section, Spinner, Switch } from '../ui/kit'
import { Icon } from '../ui/icons'
import { useNav } from '../ui/nav'
import { useConfirm, useSheet } from '../ui/sheet'
import { toast, toastError } from '../ui/toast'
import { describe, isUnreach } from '../controls/describe'
import { AllValues } from '../controls/DeviceSheet'
import { NameSheet } from './Groups'
import images from '../assets/device_images.json'

declare const __DEMO__: boolean
const IMAGES = images as Record<string, string>
export const deviceImage = (type: string) => (!__DEMO__ && IMAGES[type] ? `/config/img/devices/250/${IMAGES[type]}` : undefined)

const KIND_ICON: Record<string, string> = {
  switch: 'plug', dimmer: 'bulb', shutter: 'shutter', blind: 'blinds', thermostat: 'thermo', contact: 'window', handle: 'handle', motion: 'motion',
  climate: 'cloudSun', energy: 'bolt', key: 'button', smoke: 'smoke', lock: 'lock', water: 'drop', maintenance: 'wrench', generic: 'cube',
}
const mainChannel = (d: Device) => d.channels.find((c) => !['maintenance', 'key'].includes(kindOf(c)) && !/:\d+$/.test(c.n)) ?? d.channels.find((c) => c.i > 0) ?? d.channels[0]

export function DevicesScreen() {
  const snap = useSnapshot()
  useVersion()
  const nav = useNav()
  const [q, setQ] = useState('')
  const ql = q.toLowerCase()
  const devices = snap.devices.filter((d) => d.r && (!q || d.n.toLowerCase().includes(ql) || d.a.toLowerCase().includes(ql) || d.t.toLowerCase().includes(ql)))
  const byIf = new Map<string, Device[]>()
  for (const d of devices) byIf.set(d.if, [...(byIf.get(d.if) ?? []), d])
  return (
    <Screen title="Geräte">
      <div className="search"><Icon name="search" size={18} /><input placeholder="Name, Typ oder Seriennummer" value={q} onChange={(e) => setQ(e.target.value)} /></div>
      {[...byIf.entries()].sort().map(([iface, list]) => (
        <Section key={iface} title={IFACE_LABEL[iface] ?? iface}>
          <List>
            {list.sort((a, b) => a.n.localeCompare(b.n, 'de')).map((d) => {
              const m = mainChannel(d)
              const unreach = m ? isUnreach(m) : false
              const lowbat = store.vals.get(d.channels.find((c) => c.i === 0)?.dps.LOW_BAT?.id ?? d.channels.find((c) => c.i === 0)?.dps.LOWBAT?.id ?? -1)?.v === true
              return (
                <Row key={d.id} img={deviceImage(d.t)} icon={deviceImage(d.t) ? undefined : KIND_ICON[m ? kindOf(m) : 'generic']} iconBg="var(--fill)"
                  title={d.n} subtitle={<>{unreach && <span className="offline-dot" />}{unreach ? 'Nicht erreichbar · ' : lowbat ? 'Batterie schwach · ' : ''}{d.t} · {d.a}</>} chevron
                  onClick={() => nav.push(<DeviceScreen devId={d.id} />)} />
              )
            })}
          </List>
        </Section>
      ))}
      {!devices.length && <Empty icon="cube" title={q ? 'Keine Treffer' : 'Keine Geräte'} />}
    </Screen>
  )
}

export function DeviceScreen({ devId }: { devId: number }) {
  const snap = useSnapshot()
  useVersion()
  const nav = useNav()
  const sheet = useSheet()
  const confirm = useConfirm()
  const d = snap.devices.find((x) => x.id === devId)
  if (!d) return <Screen title="Gerät"><Empty icon="cube" title="Gerät nicht gefunden" /></Screen>
  const maint = d.channels.find((c) => c.i === 0)
  const img = deviceImage(d.t)
  const typeName = deviceTypeName(d.t)
  return (
    <Screen title={d.n}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 16, margin: '0 4px 22px' }}>
        {img ? <img src={img} alt="" style={{ width: 84, height: 84, objectFit: 'contain' }} /> : <span className="row-icon" style={{ width: 64, height: 64, borderRadius: 18, background: 'var(--fill)' }}><Icon name="cube" size={34} /></span>}
        <div style={{ minWidth: 0 }}>
          <div className="t-headline">{d.t}</div>
          {typeName && <div className="t-sub c2">{typeName}</div>}
          <div className="t-foot c2" style={{ marginTop: 2 }}>{IFACE_LABEL[d.if] ?? d.if} · {d.a}</div>
        </div>
      </div>
      <Section>
        <List>
          <Row title="Name" detail={d.n} chevron onClick={() => sheet.open((c) => <NameSheet close={c} title="Gerät umbenennen" initial={d.n} onSave={(n) => ccu.rename(d.id, n)} />)} />
          <Row title="Geräteparameter" chevron onClick={() => nav.push(<ParamsScreen iface={d.if} address={d.a} title={d.n} />)} />
        </List>
      </Section>
      {maint && <AllValues ch={maint} title="Status" />}
      <Section title="Kanäle">
        <List>
          {d.channels.filter((c) => c.i > 0).map((c) => {
            const v = describe(c)
            return <Row key={c.id} icon={KIND_ICON[kindOf(c)]} iconBg="var(--fill)" title={c.n} subtitle={`Kanal ${c.i} · ${c.t}`} detail={kindOf(c) === 'key' ? undefined : v.state} chevron onClick={() => nav.push(<ChannelScreen chId={c.id} />)} />
          })}
        </List>
      </Section>
      <Section footer="Beim Löschen wird das Gerät von der Zentrale abgemeldet. Optional wird es auf Werkseinstellungen zurückgesetzt.">
        <List>
          <Row title="Gerät löschen" destructive onClick={async () => {
            if (!(await confirm({ title: `„${d.n}“ löschen?`, message: 'Programme und Verknüpfungen mit diesem Gerät funktionieren danach nicht mehr.', confirm: 'Löschen', destructive: true }))) return
            const reset = await confirm({ title: 'Auf Werkseinstellungen zurücksetzen?', message: 'Empfohlen, wenn du das Gerät neu anlernen willst.', confirm: 'Ja, zurücksetzen' })
            try { await ccu.deleteDevice(d.if, d.a, reset); toast('Gerät gelöscht'); nav.pop() } catch (e) { toastError(e) }
          }} />
        </List>
      </Section>
    </Screen>
  )
}

export function ChannelScreen({ chId }: { chId: number }) {
  const snap = useSnapshot()
  useVersion()
  const nav = useNav()
  const sheet = useSheet()
  const ch = snap.channels.get(chId)
  if (!ch) return <Screen title="Kanal"><Empty icon="cube" title="Kanal nicht gefunden" /></Screen>
  const run = async (p: Promise<unknown>) => { try { await p; await ccu.reload() } catch (e) { toastError(e) } }
  return (
    <Screen title={ch.n}>
      <div className="t-sub c2" style={{ margin: '-8px 4px 18px' }}>{ch.t} · {ch.a}</div>
      <Section>
        <List>
          <Row title="Name" detail={ch.n} chevron onClick={() => sheet.open((c) => <NameSheet close={c} title="Kanal umbenennen" initial={ch.n} onSave={(n) => ccu.rename(ch.id, n)} />)} />
          <Row title="Favorit" right={<Switch on={!!ch.fav} label="Favorit" onChange={(v) => ccu.setFavorite(ch, v).catch(toastError)} />} />
          <Row title="Sichtbar" subtitle="In Räumen und Gewerken anzeigen" right={<Switch on={ch.vis !== false} label="Sichtbar" onChange={(v) => run(ccu.channelVisible(ch.id, v))} />} />
          <Row title="Kanalparameter" chevron onClick={() => nav.push(<ParamsScreen iface={ch.device.if} address={ch.a} title={ch.n} />)} />
          <Row title="Gerät" detail={ch.device.n} chevron onClick={() => nav.push(<DeviceScreen devId={ch.device.id} />)} />
        </List>
      </Section>
      <Membership ch={ch} kind="room" />
      <Membership ch={ch} kind="func" />
      <AllValues ch={ch} />
    </Screen>
  )
}

function Membership({ ch, kind }: { ch: Channel; kind: 'room' | 'func' }) {
  const snap = useSnapshot()
  const list = (kind === 'room' ? snap.rooms : snap.funcs).slice().sort((a, b) => tr(a.n).localeCompare(tr(b.n), 'de'))
  const member = new Set(kind === 'room' ? ch.rooms : ch.funcs)
  const toggle = async (gid: number, add: boolean) => {
    try { await ccu.groupMember(gid, ch.id, add); await ccu.reload() } catch (e) { toastError(e) }
  }
  return (
    <Section title={kind === 'room' ? 'Räume' : 'Gewerke'}>
      <List>
        {list.map((g) => (
          <Row key={g.id} title={tr(g.n)} onClick={() => toggle(g.id, !member.has(g.id))}
            right={member.has(g.id) ? <Icon name="check" size={20} style={{ color: 'var(--blue)' }} /> : undefined} />
        ))}
      </List>
    </Section>
  )
}

export function ParamsScreen({ iface, address, title, paramsetKey = 'MASTER', embedded }: { iface: string; address: string; title: string; paramsetKey?: string; embedded?: boolean }) {
  const [desc, setDesc] = useState<ParamDescription[] | null>(null)
  const [vals, setVals] = useState<Record<string, string>>({})
  const [edit, setEdit] = useState<Record<string, string>>({})
  const [err, setErr] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    let alive = true
    Promise.all([ccu.paramsetDescription(iface, address, paramsetKey), ccu.paramset(iface, address, paramsetKey)])
      .then(([d, v]) => { if (alive) { setDesc(d.filter((p) => (Number(p.OPERATIONS) & 2) && (Number(p.FLAGS) & 1)).sort((a, b) => Number(a.TAB_ORDER ?? 0) - Number(b.TAB_ORDER ?? 0))); setVals(v) } })
      .catch((e) => alive && setErr(e instanceof Error ? e.message : String(e)))
    return () => { alive = false }
  }, [iface, address, paramsetKey])

  const changed = Object.keys(edit).filter((k) => edit[k] !== vals[k])
  const save = async () => {
    if (!desc) return
    setBusy(true)
    try {
      const set = changed.map((k) => {
        const p = desc.find((x) => x.NAME === k)!
        const type = p.TYPE === 'BOOL' ? 'bool' : p.TYPE === 'FLOAT' ? 'double' : p.TYPE === 'STRING' ? 'string' : 'int'
        return { name: k, type, value: edit[k] }
      })
      await ccu.putParamset(iface, address, set, paramsetKey)
      setVals({ ...vals, ...edit })
      setEdit({})
      toast('Übertragen – batteriebetriebene Geräte übernehmen die Werte bei der nächsten Kommunikation')
    } catch (e) { toastError(e) } finally { setBusy(false) }
  }

  const body = (
    <>
      {err && <Empty icon="warn" title="Parameter nicht lesbar" text={err} />}
      {!desc && !err && <div style={{ display: 'grid', placeItems: 'center', padding: 40 }}><Spinner /></div>}
      {desc && !desc.length && <Empty icon="sliders" title="Keine einstellbaren Parameter" />}
      {desc && desc.length > 0 && (
        <Section footer="Änderungen werden erst mit „Sichern“ an das Gerät übertragen.">
          <List>{desc.map((p) => <ParamRow key={p.NAME} p={p} value={edit[p.NAME] ?? vals[p.NAME] ?? p.DEFAULT} onChange={(v) => setEdit({ ...edit, [p.NAME]: v })} dirty={p.NAME in edit && edit[p.NAME] !== vals[p.NAME]} />)}</List>
        </Section>
      )}
      {embedded && changed.length > 0 && <button className="pill-btn tint" style={{ width: '100%', justifyContent: 'center', height: 50, borderRadius: 25 }} disabled={busy} onClick={save}>{busy ? <Spinner /> : 'Parameter sichern'}</button>}
    </>
  )
  if (embedded) return body
  return (
    <Screen title={title} right={changed.length ? <button className="pill-btn tint" disabled={busy} onClick={save}>{busy ? <Spinner /> : 'Sichern'}</button> : undefined}>
      <div className="t-sub c2" style={{ margin: '-8px 4px 18px' }}>Parameter · {address}</div>
      {body}
    </Screen>
  )
}

function ParamRow({ p, value, onChange, dirty }: { p: ParamDescription; value: string; onChange: (v: string) => void; dirty: boolean }) {
  const label = paramLabel(p.NAME)
  const unit = fixUnit(p.UNIT)
  const title = <span>{label}{dirty && <span style={{ color: 'var(--blue)' }}> •</span>}</span>
  if (p.TYPE === 'BOOL') return <Row title={title} right={<Switch on={value === '1' || value === 'true'} label={label} onChange={(b) => onChange(b ? '1' : '0')} />} />
  if (p.TYPE === 'ENUM') {
    const opts = parseTclList(p.VALUE_LIST)
    return (
      <Row title={title} right={
        <select className="pill" style={{ border: 0, appearance: 'none', maxWidth: 190 }} value={value} onChange={(e) => onChange(e.target.value)}>
          {opts.map((o, i) => <option key={i} value={String(i + Number(p.MIN || 0))}>{enumLabel(o) || '–'}</option>)}
        </select>} />
    )
  }
  if ((p.TYPE === 'FLOAT' || p.TYPE === 'INTEGER') && fixUnit(p.UNIT) === 's' && Number(p.MAX) >= 111600) {
    const num = Number(value)
    const inf = num >= 111600
    return (
      <Row title={title} subtitle={`${fmtNumber(Number(p.MIN), 0)} s – unendlich · leer = unendlich`}
        right={<span style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
          <input className="field num" inputMode="decimal" style={{ width: 80, textAlign: 'right' }} placeholder="∞" defaultValue={inf ? '' : fmtNumber(num, Number.isInteger(num) ? 0 : 1)}
            onBlur={(e) => { const t = e.target.value.trim(); if (!t) return onChange(p.MAX); const x = Number(t.replace(',', '.')); if (Number.isFinite(x)) onChange(String(Math.min(Number(p.MAX), Math.max(Number(p.MIN), x)))) }} />
          <span className="c2 t-sub">s</span>
        </span>} />
    )
  }
  if (p.TYPE === 'FLOAT' || p.TYPE === 'INTEGER') {
    const num = Number(value)
    const pct = unit === '100%'
    const dec = (n: number) => (p.TYPE === 'FLOAT' && !Number.isInteger(n) ? 1 : 0)
    const shown = (n: number) => (pct ? String(Math.round(n * 100)) : fmtNumber(n, dec(n)))
    return (
      <Row title={title} subtitle={pct ? `${Math.round(Number(p.MIN) * 100)} – ${Math.round(Number(p.MAX) * 100)} %` : `${fmtNumber(Number(p.MIN), dec(Number(p.MIN)))} – ${fmtNumber(Number(p.MAX), dec(Number(p.MAX)))} ${unit}`}
        right={<span style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
          <input className="field num" inputMode="decimal" style={{ width: 80, textAlign: 'right' }} defaultValue={Number.isFinite(num) ? shown(num) : value}
            onBlur={(e) => { const t = e.target.value.trim(); let x = Number(t.includes(',') ? t.replace(/\./g, '').replace(',', '.') : t); if (pct) x = x / 100; if (Number.isFinite(x)) onChange(String(Math.min(Number(p.MAX), Math.max(Number(p.MIN), x)))) }} />
          <span className="c2 t-sub">{pct ? '%' : unit}</span>
        </span>} />
    )
  }
  return <Row title={title} right={<input className="field" style={{ textAlign: 'right', maxWidth: 180 }} defaultValue={value} onBlur={(e) => onChange(e.target.value)} />} />
}
