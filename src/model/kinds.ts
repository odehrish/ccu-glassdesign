import type { Channel, RawDatapoint, Scalar } from './types'
import { enumLabel } from './i18n'

export type Kind =
  | 'switch' | 'dimmer' | 'shutter' | 'blind' | 'thermostat' | 'contact' | 'handle' | 'motion' | 'climate'
  | 'energy' | 'key' | 'smoke' | 'lock' | 'water' | 'maintenance' | 'generic'

const MAP: Record<string, Kind> = {
  SWITCH_VIRTUAL_RECEIVER: 'switch', SWITCH: 'switch', SWITCH_TRANSMITTER: 'switch', SWITCH_PANIC: 'switch', SWITCH_SENSOR: 'switch',
  DIMMER_VIRTUAL_RECEIVER: 'dimmer', DIMMER: 'dimmer', DIMMER_TRANSMITTER: 'dimmer', UNIVERSAL_LIGHT_RECEIVER: 'dimmer', VIRTUAL_DIMMER: 'dimmer',
  SHUTTER_VIRTUAL_RECEIVER: 'shutter', SHUTTER_TRANSMITTER: 'shutter', BLIND: 'shutter', WINMATIC: 'shutter',
  BLIND_VIRTUAL_RECEIVER: 'blind', BLIND_TRANSMITTER: 'blind', JALOUSIE: 'blind',
  HEATING_CLIMATECONTROL_TRANSCEIVER: 'thermostat', CLIMATECONTROL_RT_TRANSCEIVER: 'thermostat', THERMALCONTROL_TRANSMIT: 'thermostat',
  CLIMATECONTROL_FLOOR_TRANSCEIVER: 'thermostat',
  SHUTTER_CONTACT: 'contact', SHUTTER_CONTACT_TRANSCEIVER: 'contact', CONTACT: 'contact', TILT_SENSOR: 'contact',
  ROTARY_HANDLE_SENSOR: 'handle', ROTARY_HANDLE_TRANSCEIVER: 'handle',
  MOTION_DETECTOR: 'motion', MOTIONDETECTOR_TRANSCEIVER: 'motion', MOTION_DETECTOR_TRANSCEIVER: 'motion', PRESENCEDETECTOR_TRANSCEIVER: 'motion',
  WEATHER: 'climate', WEATHER_TRANSMIT: 'climate', CLIMATE_TRANSCEIVER: 'climate', TEMPERATURE_SENSOR: 'climate',
  POWERMETER: 'energy', ENERGIE_METER_TRANSMITTER: 'energy', POWERMETER_IGL: 'energy', POWERMETER_IEC1: 'energy',
  KEY: 'key', KEY_TRANSCEIVER: 'key', VIRTUAL_KEY: 'key', REMOTE_CONTROL_TRANSMITTER: 'key',
  SMOKE_DETECTOR: 'smoke', SMOKE_DETECTOR_TEAM: 'smoke', SMOKE_DETECTOR_TEAM_V2: 'smoke',
  DOOR_LOCK_STATE_TRANSMITTER: 'lock', KEYMATIC: 'lock',
  WATER_DETECTION_TRANSMITTER: 'water', SENSOR_FOR_CARBON_DIOXIDE: 'climate',
  MAINTENANCE: 'maintenance',
}

export function kindOf(ch: Channel): Kind {
  return MAP[ch.t] ?? 'generic'
}

export const isTransmitter = (t: string) => /_TRANSMITTER$/.test(t) && !/^(ENERGIE_METER|DOOR_LOCK_STATE|WATER_DETECTION|REMOTE_CONTROL)/.test(t)

export function controlTarget(ch: Channel): Channel {
  if (!isTransmitter(ch.t)) return ch
  const base = ch.t.replace(/_TRANSMITTER$/, '')
  const rx = ch.device.channels.find((c) => c.i > ch.i && c.t === base + '_VIRTUAL_RECEIVER')
  return rx ?? ch
}

export const isFloat = (dp: { t: number }) => dp.t === 4 || dp.t === 6
export const isNumeric = (dp: { t: number }) => dp.t === 4 || dp.t === 6 || dp.t === 16
export const dpType = (dp: RawDatapoint): 'bool' | 'double' | 'int' | 'string' =>
  dp.t === 2 ? 'bool' : isFloat(dp) ? 'double' : dp.t === 20 ? 'string' : 'int'

export const isWritable = (dp: RawDatapoint) => (dp.o & 2) === 2
export const isReadable = (dp: RawDatapoint) => (dp.o & 1) === 1
export const isAction = (dp: RawDatapoint) => dp.t === 2 && dp.s === 28
export const isEnum = (dp: RawDatapoint) => dp.s === 29 && !!dp.l
export const enumList = (dp: { l?: string }) => (dp.l ? dp.l.split(';') : [])

export function fixUnit(u: string | undefined): string {
  if (!u) return ''

  return u.replace(/Â°/g, '°').replace(/Ã¼/g, 'ü').replace(/^"+|"+$/g, '').trim()
}

const TYPE_NAMES: [RegExp, string][] = [
  [/^HmIP-eTRV|^HM-CC-RT-DN|^HmIP-HEATING-?$/, 'Heizkörperthermostat'], [/^HmIP-(WTH|BWTH|STH|WGTC)|^HM-TC-IT/, 'Wandthermostat'],
  [/^HmIP-(SWDM|SWDO|SCI|SWDO-I|SWDO-PL)|^HM-Sec-SC/, 'Fensterkontakt'], [/^HmIP-SRH|^HM-Sec-RHS/, 'Fenstergriff'],
  [/^HmIP-(PS|PSM|FSM|BSM|BSL|DRSI|FSI|PCBS|MOD-OC)/, 'Schaltaktor'], [/^HmIP-(BDT|PDT|FDT|DRDI)/, 'Dimmer'],
  [/^HmIP-(BROLL|FROLL|DRBLI)/, 'Rollladenaktor'], [/^HmIP-(BBL|FBL)/, 'Jalousieaktor'], [/^HmIP-WKP/, 'Keypad'],
  [/^HmIP-(SMI|SMO|SPI|SMI55)/, 'Bewegungsmelder'], [/^HmIP-SWSD|^HM-Sec-SD/, 'Rauchmelder'], [/^HmIP-SWD$/, 'Wassermelder'],
  [/^HmIP-(WRC|BRC|RC8|KRC|WRCC|WRCD)/, 'Taster'], [/^HmIP-(STHO|SWO)/, 'Außensensor'], [/^HmIP-DLD/, 'Türschloss'],
  [/^HmIP-HEATING$/, 'Heizgruppe'],
]
export const friendlyType = (t: string) => TYPE_NAMES.find(([r]) => r.test(t))?.[1] ?? t

export function displayName(ch: Channel): string {
  const d = ch.device
  const devDefault = d.n === `${d.t} ${d.a}` || d.n === d.a
  const chDefault = ch.n === `${d.n}:${ch.i}` || ch.n === `${d.t} ${d.a}:${ch.i}` || ch.n === `${d.a}:${ch.i}`
  if (!chDefault) return ch.n
  const base = devDefault ? `${friendlyType(d.t)} ${d.a.slice(-4)}` : d.n.endsWith(' ' + d.a) ? d.n.slice(0, -(d.a.length + 1)) : d.n
  const twins = d.channels.filter((c) => c.t === ch.t && c.dp.length > 0).length > 1
  return twins ? `${base} · ${ch.i}` : base
}

const nf = (digits: number) => new Intl.NumberFormat('de-DE', { minimumFractionDigits: digits, maximumFractionDigits: digits })

export function fmtNumber(v: number, digits = 1) {
  return nf(digits).format(v)
}

export function fmtTemp(v: Scalar | undefined) {
  return typeof v === 'number' ? `${fmtNumber(v, 1)}°` : '–'
}

export function fmtPercent(v: Scalar | undefined) {
  return typeof v === 'number' ? `${Math.round(Math.min(1, v) * 100)} %` : '–'
}

export function fmtValue(dp: RawDatapoint, v: Scalar | undefined): string {
  if (v === null || v === undefined || v === '') return '–'
  if (isEnum(dp) && typeof v === 'number') return enumLabel(enumList(dp)[v] ?? String(v))
  const unit = fixUnit(dp.u)
  if (typeof v === 'boolean') return v ? 'Ja' : 'Nein'
  if (typeof v === 'number') {
    if (unit === '100%') return fmtPercent(v)
    if (dp.k === 'ENERGY_COUNTER' && v >= 1000) return `${fmtNumber(v / 1000, 2)} kWh`
    const digits = dp.t === 16 ? 0 : Math.abs(v) >= 100 ? 1 : unit === '°C' ? 1 : 2
    return `${fmtNumber(v, digits)}${unit ? (unit === '°C' || unit === '%' ? '' : ' ') + unit.replace('°C', '°C') : ''}`
  }
  return String(v)
}

export function fmtTime(ts: number): string {
  if (!ts) return '–'
  const d = new Date(ts * 1000)
  const now = new Date()
  const sameDay = d.toDateString() === now.toDateString()
  const yest = new Date(now.getTime() - 86400000).toDateString() === d.toDateString()
  const time = d.toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' })
  if (sameDay) return `Heute, ${time}`
  if (yest) return `Gestern, ${time}`
  return d.toLocaleDateString('de-DE', { day: '2-digit', month: '2-digit', year: 'numeric' }) + `, ${time}`
}

export function fmtRelative(ts: number): string {
  if (!ts) return ''
  const diff = Date.now() / 1000 - ts
  if (diff < 60) return 'gerade eben'
  if (diff < 3600) return `vor ${Math.round(diff / 60)} Min.`
  if (diff < 86400) return `vor ${Math.round(diff / 3600)} Std.`
  return fmtTime(ts)
}
