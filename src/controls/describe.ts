import type { Channel, Scalar } from '../model/types'
import { controlTarget, enumList, fmtNumber, fmtPercent, fmtTemp, kindOf, type Kind } from '../model/kinds'
import { getVal, store } from '../model/store'
import { enumLabel, tr } from '../model/i18n'
import { ccu } from '../api/ccu'

export interface View {
  kind: Kind
  icon: string
  accent: string
  on: boolean
  state: string
  level?: number
  alert?: boolean
  unreach?: boolean
  toggle?: () => Promise<void>
  target: Channel
}

const LIGHT_RX = /licht|lampe|leuchte|spot|led|strahler|light|deckenl|stehl/i

export function isLight(ch: Channel): boolean {
  if (LIGHT_RX.test(ch.n) || LIGHT_RX.test(ch.device.n)) return true
  return ch.funcs.some((f) => tr(store.snap.funcs.find((x) => x.id === f)?.n) === 'Licht')
}

const isDoor = (ch: Channel) => /tür|tuer|door|tor\b|eingang/i.test(ch.n)

export function maintenanceOf(ch: Channel): Channel | undefined {
  return ch.device.channels.find((c) => c.i === 0)
}

export function isUnreach(ch: Channel): boolean {
  const m = maintenanceOf(ch)
  return getVal(m?.dps.UNREACH) === true
}

const num = (v: Scalar | undefined) => (typeof v === 'number' ? v : undefined)

export function describe(ch: Channel): View {
  const kind = kindOf(ch)
  const target = controlTarget(ch)
  const d = ch.dps
  const unreach = isUnreach(ch)
  const base = { kind, target, unreach }
  const out = (v: Omit<View, 'kind' | 'target' | 'unreach'>): View => ({ ...base, ...v, state: unreach ? 'Keine Verbindung' : v.state })

  switch (kind) {
    case 'switch': {
      const on = getVal(d.STATE ?? target.dps.STATE) === true
      const light = isLight(ch)
      return out({
        icon: light ? (on ? 'bulbOn' : 'bulb') : on ? 'plugOn' : 'plug', accent: light ? 'var(--yellow)' : 'var(--green)', on,
        state: on ? 'Ein' : 'Aus', toggle: () => ccu.setValue(target, 'STATE', !on),
      })
    }
    case 'dimmer': {
      const lv = num(getVal(d.LEVEL ?? target.dps.LEVEL)) ?? 0
      return out({
        icon: lv > 0 ? 'bulbOn' : 'bulb', accent: 'var(--yellow)', on: lv > 0, level: Math.min(1, lv), state: lv > 0 ? fmtPercent(lv) : 'Aus',
        toggle: () => ccu.setValue(target, 'LEVEL', lv > 0 ? 0 : 1),
      })
    }
    case 'shutter':
    case 'blind': {
      const lv = num(getVal(d.LEVEL ?? target.dps.LEVEL)) ?? 0
      const state = lv >= 0.995 ? 'Offen' : lv <= 0.005 ? 'Geschlossen' : `${Math.round(lv * 100)} % offen`
      return out({
        icon: kind === 'blind' ? 'blinds' : 'shutter', accent: 'var(--blue)', on: lv > 0.005, level: Math.min(1, lv), state,
        toggle: () => ccu.setValue(target, 'LEVEL', lv > 0.5 ? 0 : 1),
      })
    }
    case 'thermostat': {
      const act = num(getVal(d.ACTUAL_TEMPERATURE))
      const set = num(getVal(d.SET_POINT_TEMPERATURE ?? d.SET_TEMPERATURE))
      const valve = num(getVal(d.LEVEL)) ?? (num(getVal(d.VALVE_STATE)) ?? 0) / 100
      const boost = getVal(d.BOOST_MODE) === true
      const heating = (valve ?? 0) > 0.05 || boost
      const hum = num(getVal(d.HUMIDITY))
      return out({
        icon: heating ? 'flame' : 'thermo', accent: 'var(--orange)', on: heating,
        state: `${fmtTemp(act)}${set !== undefined ? ` · Soll ${fmtNumber(set, set % 1 ? 1 : 0)}°` : ''}${hum !== undefined && set === undefined ? ` · ${hum} %` : ''}${boost ? ' · Boost' : ''}`,
      })
    }
    case 'contact': {
      const v = getVal(d.STATE)
      const open = v === true || (typeof v === 'number' && v > 0)
      const door = isDoor(ch)
      return out({ icon: door ? 'door' : open ? 'windowOpen' : 'window', accent: 'var(--orange)', on: open, state: open ? 'Offen' : 'Geschlossen' })
    }
    case 'handle': {
      const v = num(getVal(d.STATE)) ?? 0
      const list = enumList(d.STATE ?? {})
      return out({ icon: 'handle', accent: 'var(--orange)', on: v > 0, state: enumLabel(list[v] ?? (v === 0 ? 'CLOSED' : v === 1 ? 'TILTED' : 'OPEN')) })
    }
    case 'motion': {
      const m = getVal(d.MOTION ?? d.PRESENCE_DETECTION_STATE) === true
      const lux = num(getVal(d.ILLUMINATION ?? d.BRIGHTNESS))
      return out({ icon: 'motion', accent: 'var(--teal)', on: m, state: `${m ? 'Bewegung' : 'Ruhe'}${lux !== undefined ? ` · ${fmtNumber(lux, 0)} lx` : ''}` })
    }
    case 'climate': {
      const t = num(getVal(d.ACTUAL_TEMPERATURE ?? d.TEMPERATURE))
      const h = num(getVal(d.HUMIDITY))
      return out({ icon: 'cloudSun', accent: 'var(--cyan)', on: false, state: [t !== undefined ? fmtTemp(t) : '', h !== undefined ? `${h} %` : ''].filter(Boolean).join(' · ') || '–' })
    }
    case 'energy': {
      const p = num(getVal(d.POWER))
      return out({ icon: 'bolt', accent: 'var(--yellow)', on: (p ?? 0) > 0.5, state: p !== undefined ? `${fmtNumber(p, p >= 100 ? 0 : 1)} W` : '–' })
    }
    case 'key':
      return out({ icon: 'button', accent: 'var(--indigo)', on: false, state: 'Taster', toggle: d.PRESS_SHORT && (d.PRESS_SHORT.o & 2) ? () => ccu.setValue(ch, 'PRESS_SHORT', true, { optimistic: false }) : undefined })
    case 'smoke': {
      const v = getVal(d.SMOKE_DETECTOR_ALARM_STATUS ?? d.STATE)
      const alarm = v === true || (typeof v === 'number' && v > 0)
      return out({ icon: 'smoke', accent: 'var(--red)', on: alarm, alert: alarm, state: alarm ? (typeof v === 'number' ? enumLabel(enumList(d.SMOKE_DETECTOR_ALARM_STATUS ?? {})[v] ?? 'Alarm') : 'Alarm') : 'Kein Rauch' })
    }
    case 'lock': {
      let locked: boolean | undefined
      if (d.LOCK_STATE) { const v = num(getVal(d.LOCK_STATE)); locked = v === 1 ? true : v === 2 ? false : undefined }
      else if (d.STATE) locked = getVal(d.STATE) === false
      return out({ icon: locked === false ? 'lockOpen' : 'lock', accent: locked === false ? 'var(--orange)' : 'var(--teal)', on: locked === false, state: locked === undefined ? 'Unbekannt' : locked ? 'Verriegelt' : 'Entriegelt' })
    }
    case 'water': {
      const w = getVal(d.WATERLEVEL_DETECTED ?? d.MOISTURE_DETECTED ?? d.STATE) === true
      return out({ icon: 'drop', accent: 'var(--blue)', on: w, alert: w, state: w ? 'Wasser erkannt' : 'Trocken' })
    }
    case 'maintenance':
      return out({ icon: 'wrench', accent: 'var(--label2)', on: false, state: 'Wartung' })
    default: {
      const first = ch.dp.find((p) => p.o & 1)
      const v = first ? getVal(first) : undefined
      return out({ icon: 'cube', accent: 'var(--blue)', on: v === true, state: first ? `${typeof v === 'number' ? fmtNumber(v, 1) : v === true ? 'Ein' : v === false ? 'Aus' : v ?? '–'}` : '–' })
    }
  }
}
