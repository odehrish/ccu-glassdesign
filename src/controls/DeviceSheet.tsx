import { useRef, useState } from 'react'
import type { Channel, RawDatapoint, Scalar } from '../model/types'
import { getVal, store, useVersion, useDpValue } from '../model/store'
import { describe, maintenanceOf } from './describe'
import { displayName, enumList, fixUnit, fmtNumber, fmtPercent, fmtRelative, fmtValue, isAction, isEnum, isFloat, isNumeric, isWritable } from '../model/kinds'
import { enumLabel, paramLabel, tr } from '../model/i18n'
import { ccu } from '../api/ccu'
import { SheetHeader, useConfirm } from '../ui/sheet'
import { HSlider, List, Row, Section, Segmented, Stepper, Switch, VSlider } from '../ui/kit'
import { Icon } from '../ui/icons'
import { haptic } from '../ui/physics'
import { toast, toastError } from '../ui/toast'

const run = async (p: Promise<unknown>) => { try { await p } catch (e) { toastError(e) } }

export function DeviceSheet({ ch, close, onSettings }: { ch: Channel; close: () => void; onSettings?: (ch: Channel) => void }) {
  useVersion()
  const live = store.snap.channels.get(ch.id) ?? ch
  const v = describe(live)
  const rooms = live.rooms.map((r) => tr(store.snap.rooms.find((x) => x.id === r)?.n)).filter(Boolean).join(', ')
  const [showAll, setShowAll] = useState(false)
  const fav = !!live.fav

  return (
    <>
      <SheetHeader title={displayName(live)} subtitle={[rooms, v.state].filter(Boolean).join(' · ')} onClose={close}
        right={
          <button className="circle-btn glass-thin" style={{ width: 36, height: 36, color: fav ? 'var(--yellow)' : undefined }} data-nodrag
            aria-label={fav ? 'Aus Favoriten entfernen' : 'Zu Favoriten'}
            onClick={() => run(ccu.setFavorite(live, !fav).then(() => toast(fav ? 'Aus Favoriten entfernt' : 'Zu Favoriten hinzugefügt')))}>
            <Icon name={fav ? 'starFill' : 'star'} size={19} />
          </button>
        } />
      <div className="sheet-body">
        {v.unreach && (
          <div className="banner glass-thin" style={{ marginTop: 4 }}>
            <span className="row-icon" style={{ background: 'var(--red)' }}><Icon name="signalSlash" /></span>
            <div className="t-sub">Das Gerät ist nicht erreichbar. Befehle werden evtl. nicht ausgeführt.</div>
          </div>
        )}
        <Control ch={live} />
        <Section title={undefined}>
          <List>
            <Row icon="list" iconBg="var(--indigo)" title={showAll ? 'Weniger anzeigen' : 'Alle Werte'} onClick={() => setShowAll(!showAll)} chevron={!showAll} />
            {onSettings && <Row icon="gear" iconBg="var(--label2)" title="Geräteeinstellungen" subtitle={`${live.device.n} · ${live.device.t}`} chevron onClick={() => { close(); onSettings(live) }} />}
          </List>
        </Section>
        {showAll && <AllValues ch={live} />}
      </div>
    </>
  )
}

function Control({ ch }: { ch: Channel }) {
  const v = describe(ch)
  const t = v.target
  switch (v.kind) {
    case 'switch':
      return (
        <div className="big-control">
          <button className={'power-btn' + (v.on ? ' on' : '')} style={{ ['--accent' as string]: v.accent }} onClick={() => { haptic(); run(v.toggle!()) }} aria-pressed={v.on} aria-label="Ein/Aus">
            <Icon name={v.icon} />
            <div className="t-headline" style={{ marginTop: 8 }}>{v.on ? 'Ein' : 'Aus'}</div>
          </button>
        </div>
      )
    case 'dimmer':
      return (
        <>
          <div className="big-value">{v.on ? fmtPercent(v.level) : 'Aus'}</div>
          <div className="big-control"><VSlider ariaLabel="Helligkeit" value={v.level ?? 0} accent="var(--yellow)" icon="bulbOn" onCommit={(x) => run(ccu.setValue(t, 'LEVEL', x))} /></div>
          <Quick values={[[0, 'Aus'], [0.25, '25 %'], [0.5, '50 %'], [1, '100 %']]} onPick={(x) => run(ccu.setValue(t, 'LEVEL', x))} />
        </>
      )
    case 'shutter':
    case 'blind': {
      const slat = getVal(ch.dps.LEVEL_2 ?? t.dps.LEVEL_2)
      return (
        <>
          <div className="big-value">{v.state === 'Offen' || v.state === 'Geschlossen' ? v.state : fmtPercent(v.level)}</div>
          <div className="big-control"><VSlider ariaLabel="Position" value={v.level ?? 0} slats icon={v.icon} onCommit={(x) => run(ccu.setValue(t, 'LEVEL', x))} /></div>
          <div className="round-btns">
            <button className="round-btn" aria-label="Öffnen" onClick={() => run(ccu.setValue(t, 'LEVEL', 1))}><Icon name="up" /></button>
            <button className="round-btn" aria-label="Stopp" onClick={() => run(ccu.setValue(t, 'STOP', true, { optimistic: false }))}><Icon name="stop" /></button>
            <button className="round-btn" aria-label="Schließen" onClick={() => run(ccu.setValue(t, 'LEVEL', 0))}><Icon name="down" /></button>
          </div>
          {typeof slat === 'number' && (
            <Section title="Lamellen">
              <HSlider value={slat} onCommit={(x) => run(ccu.setValue(t, 'LEVEL_2', Math.round(x * 100) / 100))} format={(x) => `${Math.round(x * 100)} %`} />
            </Section>
          )}
        </>
      )
    }
    case 'thermostat':
      return <Thermostat ch={ch} />
    case 'lock':
      return <Lock ch={ch} />
    case 'key':
      return (
        <div className="round-btns" style={{ margin: '26px 0' }}>
          {ch.dps.PRESS_SHORT && isWritable(ch.dps.PRESS_SHORT) && <button className="pill-btn glass" onClick={() => run(ccu.setValue(ch, 'PRESS_SHORT', true, { optimistic: false }).then(() => toast('Kurzer Tastendruck gesendet')))}>Kurz drücken</button>}
          {ch.dps.PRESS_LONG && isWritable(ch.dps.PRESS_LONG) && <button className="pill-btn glass" onClick={() => run(ccu.setValue(ch, 'PRESS_LONG', true, { optimistic: false }).then(() => toast('Langer Tastendruck gesendet')))}>Lang drücken</button>}
        </div>
      )
    case 'maintenance':
      return null
    default:
      return (
        <div style={{ padding: '26px 0 22px', textAlign: 'center' }}>
          <div className="tile-icon" style={{ margin: '0 auto 14px', width: 72, height: 72, borderRadius: 36, background: v.on ? v.accent : 'var(--fill3)', color: v.on ? '#fff' : 'var(--label2)' }}>
            <Icon name={v.icon} size={36} />
          </div>
          <div className="t-title1">{v.state}</div>
          <Stats ch={ch} />
          {v.kind === 'generic' && <AllValues ch={ch} writableOnly />}
        </div>
      )
  }
}

function Quick({ values, onPick }: { values: [number, string][]; onPick: (v: number) => void }) {
  return (
    <div className="pill-row" style={{ justifyContent: 'center', marginBottom: 22 }}>
      {values.map(([v, l]) => <button key={l} className="pill" onClick={() => { haptic(); onPick(v) }}>{l}</button>)}
    </div>
  )
}

function Stats({ ch }: { ch: Channel }) {
  const keys = ['ACTUAL_TEMPERATURE', 'HUMIDITY', 'ILLUMINATION', 'POWER', 'ENERGY_COUNTER', 'VOLTAGE', 'CURRENT', 'FREQUENCY']
  const items = keys.map((k) => ch.dps[k]).filter(Boolean) as RawDatapoint[]
  if (!items.length) return null
  return (
    <div className="pill-row" style={{ justifyContent: 'center', marginTop: 14 }}>
      {items.map((dp) => <span key={dp.id} className="pill"><span className="c2" style={{ fontWeight: 500 }}>{paramLabel(dp.k)}</span> {fmtValue(dp, getVal(dp))}</span>)}
    </div>
  )
}

function Thermostat({ ch }: { ch: Channel }) {
  const d = ch.dps
  const setDp = d.SET_POINT_TEMPERATURE ?? d.SET_TEMPERATURE
  const set = Number(useDpValue(setDp) ?? 20)
  const act = useDpValue(d.ACTUAL_TEMPERATURE)
  const hum = useDpValue(d.HUMIDITY)
  const valve = useDpValue(d.LEVEL) ?? (typeof getVal(d.VALVE_STATE) === 'number' ? Number(getVal(d.VALVE_STATE)) / 100 : undefined)
  const boost = useDpValue(d.BOOST_MODE) === true
  const isHmip = !!d.SET_POINT_TEMPERATURE
  const modeRaw = useDpValue(isHmip ? d.SET_POINT_MODE : d.CONTROL_MODE)
  const mode = Number(modeRaw ?? 0) === 1 ? 'manu' : 'auto'
  const min = setDp?.mi ?? 4.5
  const max = setDp?.ma ?? 30.5
  const [drag, setDrag] = useState<number | null>(null)
  const shown = drag ?? set
  const commit = (x: number) => {
    const val = Math.round(Math.min(max, Math.max(min, x)) * 2) / 2
    if (isHmip) run(ccu.setValue(ch, 'SET_POINT_TEMPERATURE', val))
    else run(ccu.setValue(ch, 'SET_TEMPERATURE', val))
  }
  const setMode = (m: 'auto' | 'manu') => {
    if (isHmip) run(ccu.setValue(ch, 'CONTROL_MODE', m === 'auto' ? 0 : 1, { optimistic: false }).then(() => store.setLocal(d.SET_POINT_MODE!.id, m === 'auto' ? 0 : 1)))
    else if (m === 'auto') run(ccu.setValue(ch, 'AUTO_MODE', true, { optimistic: false }))
    else run(ccu.setValue(ch, 'MANU_MODE', set, { optimistic: false }))
  }
  return (
    <>
      <Dial value={shown} min={min} max={max} actual={typeof act === 'number' ? act : undefined}
        onDrag={setDrag} onCommit={(x) => { setDrag(null); commit(x) }} heating={(typeof valve === 'number' && valve > 0.05) || boost} />
      <div className="round-btns" style={{ marginTop: -6 }}>
        <Stepper onMinus={() => commit(set - 0.5)} onPlus={() => commit(set + 0.5)} />
      </div>
      <div className="pill-row" style={{ justifyContent: 'center', marginBottom: 18 }}>
        {typeof act === 'number' && <span className="pill"><Icon name="thermo" size={16} /> Ist {fmtNumber(act, 1)}°</span>}
        {typeof hum === 'number' && <span className="pill"><Icon name="humidity" size={16} /> {hum} %</span>}
        {typeof valve === 'number' && <span className="pill"><Icon name="flame" size={16} /> Ventil {Math.round(valve * 100)} %</span>}
        {d.WINDOW_STATE && getVal(d.WINDOW_STATE) === 1 && <span className="pill" style={{ background: 'var(--orange)', color: '#fff' }}><Icon name="windowOpen" size={16} /> Fenster offen</span>}
      </div>
      {(d.CONTROL_MODE || d.AUTO_MODE) && (
        <div style={{ marginBottom: 14 }}>
          <Segmented value={mode} onChange={setMode} options={[{ value: 'auto', label: 'Automatik' }, { value: 'manu', label: 'Manuell' }]} />
        </div>
      )}
      {d.BOOST_MODE && isWritable(d.BOOST_MODE) && (
        <List>
          <Row icon="boost" iconBg="var(--orange)" title="Boost" subtitle="Ventil kurzzeitig voll öffnen"
            right={<Switch on={boost} label="Boost" onChange={(b) => run(ccu.setValue(ch, 'BOOST_MODE', isAction(d.BOOST_MODE!) ? true : b))} />} />
        </List>
      )}
      <div style={{ height: 18 }} />
    </>
  )
}

function Dial({ value, min, max, actual, onDrag, onCommit, heating }: { value: number; min: number; max: number; actual?: number; onDrag: (v: number) => void; onCommit: (v: number) => void; heating: boolean }) {
  const ref = useRef<HTMLDivElement>(null)
  const dragging = useRef(false)
  const last = useRef(value)
  const R = 112, C = 130, SWEEP = 270, START = 135
  const frac = (x: number) => Math.min(1, Math.max(0, (x - min) / (max - min)))
  const pt = (f: number) => {
    const a = ((START + f * SWEEP) * Math.PI) / 180
    return [C + R * Math.cos(a), C + R * Math.sin(a)]
  }
  const arc = (f0: number, f1: number) => {
    const [x0, y0] = pt(f0), [x1, y1] = pt(f1)
    const large = (f1 - f0) * SWEEP > 180 ? 1 : 0
    return `M ${x0} ${y0} A ${R} ${R} 0 ${large} 1 ${x1} ${y1}`
  }
  const fromPointer = (e: React.PointerEvent) => {
    const r = ref.current!.getBoundingClientRect()
    let ang = (Math.atan2(e.clientY - (r.top + r.height / 2), e.clientX - (r.left + r.width / 2)) * 180) / Math.PI
    ang = (ang - START + 720) % 360
    if (ang > SWEEP) ang = ang - SWEEP > (360 - SWEEP) / 2 ? 0 : SWEEP
    return Math.round((min + (ang / SWEEP) * (max - min)) * 2) / 2
  }
  const f = frac(value)
  const [kx, ky] = pt(f)
  const color = heating ? 'var(--orange)' : 'var(--blue)'
  return (
    <div ref={ref} className="thermo" data-nodrag role="slider" aria-label="Solltemperatur" aria-valuemin={min} aria-valuemax={max} aria-valuenow={value}
      onPointerDown={(e) => { (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId); dragging.current = true; last.current = fromPointer(e); onDrag(last.current) }}
      onPointerMove={(e) => { if (dragging.current) { const v = fromPointer(e); if (v !== last.current) { last.current = v; haptic() ; onDrag(v) } } }}
      onPointerUp={() => { if (dragging.current) { dragging.current = false; onCommit(last.current) } }}>
      <svg viewBox="0 0 260 260">
        <path d={arc(0, 1)} stroke="var(--fill2)" strokeWidth="22" fill="none" strokeLinecap="round" />
        <path d={arc(0, Math.max(0.001, f))} stroke={color} strokeWidth="22" fill="none" strokeLinecap="round" style={{ transition: 'stroke 0.4s' }} />
        {actual !== undefined && (() => { const [ax, ay] = pt(frac(actual)); return <circle cx={ax} cy={ay} r="3.5" fill="var(--label)" opacity="0.7" /> })()}
        <circle cx={kx} cy={ky} r="15" fill="#fff" style={{ filter: 'drop-shadow(0 2px 6px rgba(0,0,0,0.3))' }} />
      </svg>
      <div className="thermo-center">
        <div className="t-foot c2" style={{ fontWeight: 600 }}>{heating ? 'HEIZT AUF' : 'SOLL'}</div>
        <div className="big-value rounded" style={{ fontSize: '3.6rem' }}>{fmtNumber(value, value % 1 ? 1 : 0)}°</div>
      </div>
    </div>
  )
}

function Lock({ ch }: { ch: Channel }) {
  const v = describe(ch)
  const confirm = useConfirm()
  const d = ch.dps
  const isHmip = !!d.LOCK_TARGET_LEVEL
  const locked = v.state === 'Verriegelt'
  const act = async (what: 'lock' | 'unlock' | 'open') => {
    if (what === 'open' && !(await confirm({ title: 'Tür öffnen?', message: 'Die Falle wird zurückgezogen und die Tür kann aufgedrückt werden.', confirm: 'Öffnen' }))) return
    haptic('medium')
    if (isHmip) await run(ccu.setValue(ch, 'LOCK_TARGET_LEVEL', what === 'lock' ? 0 : what === 'unlock' ? 1 : 2, { optimistic: false }))
    else if (what === 'open') await run(ccu.setValue(ch, 'OPEN', true, { optimistic: false }))
    else await run(ccu.setValue(ch, 'STATE', what === 'unlock'))
  }
  return (
    <div style={{ textAlign: 'center', padding: '20px 0 24px' }}>
      <button className={'power-btn' + (locked ? '' : ' on')} style={{ ['--accent' as string]: 'var(--orange)', margin: '0 auto', height: 220 }} onClick={() => act(locked ? 'unlock' : 'lock')}>
        <Icon name={locked ? 'lock' : 'lockOpen'} />
        <div className="t-headline" style={{ marginTop: 8 }}>{locked ? 'Entriegeln' : 'Verriegeln'}</div>
      </button>
      <div className="t-sub c2" style={{ margin: '12px 0' }}>Aktuell: {v.state}</div>
      {(d.LOCK_TARGET_LEVEL || d.OPEN) && <button className="pill-btn glass" onClick={() => act('open')}><Icon name="door" size={20} /> Tür öffnen</button>}
    </div>
  )
}

export function AllValues({ ch, writableOnly, title = 'Werte' }: { ch: Channel; writableOnly?: boolean; title?: string }) {
  const all = [...ch.dp, ...(ch.i !== 0 && !writableOnly ? maintenanceOf(ch)?.dp.filter((p) => ['UNREACH', 'LOW_BAT', 'LOWBAT', 'RSSI_DEVICE', 'OPERATING_VOLTAGE'].includes(p.k)) ?? [] : [])]
  const HIDE = new Set(['ON_TIME', 'RAMP_TIME', 'INSTALL_TEST', 'COMBINED_PARAMETER', 'DURATION_VALUE', 'DURATION_UNIT', 'RAMP_TIME_VALUE', 'RAMP_TIME_UNIT'])
  const list = all.filter((dp) => !HIDE.has(dp.k) && (writableOnly ? isWritable(dp) : (dp.o & 1) || isWritable(dp)))
  if (!list.length) return null
  return (
    <Section title={writableOnly ? undefined : title} style={{ textAlign: 'left', marginTop: writableOnly ? 22 : 0 }}>
      <List>{list.map((dp) => <DpRow key={dp.id} ch={dp.id && ch.dp.includes(dp) ? ch : maintenanceOf(ch)!} dp={dp} />)}</List>
    </Section>
  )
}

export function DpRow({ ch, dp }: { ch: Channel; dp: RawDatapoint }) {
  const v = useDpValue(dp)
  const ts = (store.vals.get(dp.id)?.ts) ?? 0
  const w = isWritable(dp)
  const label = paramLabel(dp.k)
  const set = (x: Scalar) => run(ccu.setValue(ch, dp.k, x))
  let right: React.ReactNode = <span className="detail">{fmtValue(dp, v)}</span>
  if (w) {
    if (isAction(dp)) right = <button className="pill" onClick={() => run(ccu.setValue(ch, dp.k, true, { optimistic: false }).then(() => toast(`${label} ausgelöst`)))}>Auslösen</button>
    else if (dp.t === 2) right = <Switch on={v === true} onChange={(b) => set(b)} label={label} />
    else if (isEnum(dp)) {
      const opts = enumList(dp)
      right = (
        <select className="pill" style={{ border: 0, appearance: 'none', maxWidth: 170 }} value={typeof v === 'number' ? v : 0} onChange={(e) => set(Number(e.target.value))} data-nodrag>
          {opts.map((o, i) => <option key={i} value={i}>{enumLabel(o)}</option>)}
        </select>
      )
    } else if (isNumeric(dp)) {
      const mi = dp.mi ?? 0, ma = dp.ma ?? 100
      if (fixUnit(dp.u) === '100%' || (ma - mi <= 1.1 && isFloat(dp))) {
        return (
          <div className="row" style={{ display: 'block' }}>
            <div className="t-sub" style={{ marginBottom: 8 }}>{label}</div>
            <HSlider value={typeof v === 'number' ? v : 0} min={mi} max={Math.min(1, ma)} onCommit={(x) => set(Math.round(x * 100) / 100)} format={(x) => fmtPercent(x)} />
          </div>
        )
      }
      right = <NumberEdit dp={dp} value={typeof v === 'number' ? v : 0} onSet={set} />
    } else if (dp.t === 20) right = <TextEdit value={String(v ?? '')} onSet={set} />
  }
  return <Row title={label} subtitle={ts ? fmtRelative(ts) : undefined} right={right} />
}

function NumberEdit({ dp, value, onSet }: { dp: RawDatapoint; value: number; onSet: (v: number) => void }) {
  const [s, setS] = useState<string | null>(null)
  const step = dp.t === 16 ? 1 : (dp.ma ?? 100) - (dp.mi ?? 0) > 50 ? 1 : 0.5
  const clamp = (x: number) => Math.min(dp.ma ?? Infinity, Math.max(dp.mi ?? -Infinity, x))
  return (
    <span style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
      <input className="field num" inputMode="decimal" style={{ width: 70, textAlign: 'right' }} data-nodrag
        value={s ?? fmtNumber(value, dp.t === 16 ? 0 : 1)} onChange={(e) => setS(e.target.value)}
        onBlur={() => { if (s !== null) { const x = Number(s.replace(',', '.')); if (Number.isFinite(x)) onSet(clamp(x)); setS(null) } }}
        onKeyDown={(e) => { if (e.key === 'Enter') (e.target as HTMLInputElement).blur() }} />
      <span className="c2 t-sub">{fixUnit(dp.u)}</span>
      <Stepper onMinus={() => onSet(clamp(value - step))} onPlus={() => onSet(clamp(value + step))} />
    </span>
  )
}

function TextEdit({ value, onSet }: { value: string; onSet: (v: string) => void }) {
  const [s, setS] = useState<string | null>(null)
  return (
    <input className="field" style={{ textAlign: 'right', maxWidth: 200 }} data-nodrag value={s ?? value} onChange={(e) => setS(e.target.value)}
      onBlur={() => { if (s !== null && s !== value) onSet(s); setS(null) }} onKeyDown={(e) => { if (e.key === 'Enter') (e.target as HTMLInputElement).blur() }} />
  )
}
