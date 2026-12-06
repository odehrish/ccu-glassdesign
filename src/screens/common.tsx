import type { Channel, RawGroup } from '../model/types'
import { store } from '../model/store'
import { displayName, kindOf } from '../model/kinds'
import { tr } from '../model/i18n'
import { useSheet } from '../ui/sheet'
import { useNav } from '../ui/nav'
import { DeviceSheet } from '../controls/DeviceSheet'
import { Tile } from '../controls/Tile'
import { ChannelScreen } from './Devices'
import { ccu } from '../api/ccu'
import { toast, toastError } from '../ui/toast'
import { List, Row } from '../ui/kit'
import { Icon } from '../ui/icons'

export const isCentral = (ch: Channel) => /RCV-50$|^HmIP-RFUSB|^HmIP-CCU|^HM-CCU|^RPI-RF-MOD|^HM-RCV/.test(ch.device.t)

export function groupChannels(g: RawGroup): Channel[] {
  const out: Channel[] = []
  for (const id of g.c) {
    const ch = store.snap.channels.get(id)
    if (ch && ch.vis !== false && ch.dp.length && kindOf(ch) !== 'maintenance' && ch.device.r && !isCentral(ch)) out.push(ch)
  }
  return out.sort((a, b) => displayName(a).localeCompare(displayName(b), 'de'))
}

export function tileWorthy(ch: Channel): boolean {
  if (!ch.device.r || ch.vis === false || !ch.dp.length || isCentral(ch)) return false
  const k = kindOf(ch)
  if (k === 'maintenance' || k === 'key') return false
  if (ch.device.t === 'HmIP-HEATING') return ch.t === 'HEATING_CLIMATECONTROL_TRANSCEIVER'
  if (/WEEK_PROFILE|^ACCESS_TRANSCEIVER$|ALARM_COND|^COND_SWITCH/.test(ch.t)) return false
  if (/_VIRTUAL_RECEIVER$/.test(ch.t) && ch.device.channels.some((c) => c.t === ch.t.replace(/_VIRTUAL_RECEIVER$/, '_TRANSMITTER') && c.dp.length)) return false
  return true
}

export function unassignedSections(): { title: string; channels: Channel[]; extra?: Channel[] }[] {
  const inRooms = new Set(store.snap.rooms.flatMap((r) => r.c))
  const list = [...store.snap.channels.values()].filter((c) => !inRooms.has(c.id) && tileWorthy(c))
    .sort((a, b) => displayName(a).localeCompare(displayName(b), 'de'))
  const by = (kinds: string[]) => list.filter((c) => kinds.includes(kindOf(c)))
  const heat = by(['thermostat'])
  const groups = heat.filter((c) => c.device.t === 'HmIP-HEATING')
  const single = heat.filter((c) => c.device.t !== 'HmIP-HEATING')
  const known = ['thermostat', 'contact', 'handle', 'lock', 'switch', 'dimmer', 'shutter', 'blind', 'motion', 'climate', 'smoke', 'water', 'energy']
  return [
    { title: 'Heizung', channels: groups.length ? groups : single, extra: groups.length ? single : undefined },
    { title: 'Fenster & Türen', channels: by(['contact', 'handle', 'lock']) },
    { title: 'Licht & Steckdosen', channels: by(['switch', 'dimmer']) },
    { title: 'Rollläden', channels: by(['shutter', 'blind']) },
    { title: 'Sensoren', channels: by(['motion', 'climate', 'smoke', 'water', 'energy']) },
    { title: 'Weitere', channels: list.filter((c) => !known.includes(kindOf(c))) },
  ].filter((x) => x.channels.length)
}

export function favorites(): Channel[] {
  return [...store.snap.channels.values()].filter((c) => c.fav).sort((a, b) => (Number(a.fav) || 0) - (Number(b.fav) || 0))
}

export function roomName(id: number) {
  return tr(store.snap.rooms.find((r) => r.id === id)?.n)
}

export function useOpenChannel() {
  const sheet = useSheet()
  const nav = useNav()
  const openSettings = (ch: Channel) => nav.push(<ChannelScreen chId={ch.id} />)
  const open = (ch: Channel) => sheet.open((close) => <DeviceSheet ch={ch} close={close} onSettings={openSettings} />)
  const menu = (ch: Channel) =>
    sheet.open((close) => (
      <div className="sheet-body" style={{ paddingTop: 16 }}>
        <div className="t-headline" style={{ textAlign: 'center', marginBottom: 14 }}>{ch.n}</div>
        <List>
          <Row icon="sliders" iconBg="var(--blue)" title="Steuerung öffnen" onClick={() => { close(); open(ch) }} />
          <Row icon={ch.fav ? 'starFill' : 'star'} iconBg="var(--yellow)" title={ch.fav ? 'Aus Favoriten entfernen' : 'Zu Favoriten hinzufügen'}
            onClick={async () => { close(); try { await ccu.setFavorite(ch, !ch.fav); toast(ch.fav ? 'Aus Favoriten entfernt' : 'Zu Favoriten hinzugefügt') } catch (e) { toastError(e) } }} />
          <Row icon="gear" iconBg="var(--label2)" title="Einstellungen" onClick={() => { close(); openSettings(ch) }} />
        </List>
      </div>
    ))
  return { open, menu, openSettings }
}

export function TileGrid({ channels }: { channels: Channel[] }) {
  const { open, menu } = useOpenChannel()
  return (
    <div className="tiles">
      {channels.map((ch) => <Tile key={ch.id} ch={ch} onOpen={open} onMenu={menu} />)}
    </div>
  )
}

const FUNC_ICON: Record<string, [string, string]> = {
  Licht: ['bulb', 'var(--yellow)'], Heizung: ['flame', 'var(--orange)'], Klima: ['snow', 'var(--cyan)'], Wetter: ['cloudSun', 'var(--teal)'],
  Umwelt: ['sun', 'var(--green)'], Sicherheit: ['lock', 'var(--red)'], Verschluss: ['shutter', 'var(--blue)'], Taster: ['button', 'var(--indigo)'],
  Zentrale: ['home', 'var(--purple)'], Energiemanagement: ['bolt', 'var(--yellow)'],
}
export function funcIcon(name: string): [string, string] {
  return FUNC_ICON[tr(name)] ?? ['layers', 'var(--blue)']
}

const ROOM_ICONS: [RegExp, string][] = [
  [/wohn|living/i, 'home'], [/küche|kueche|kitchen/i, 'flame'], [/schlaf|bed/i, 'person'], [/kind/i, 'sparkle'], [/büro|buero|office/i, 'cube'],
  [/bad|wc|bath/i, 'drop'], [/garage/i, 'door'], [/garten|garden|terrass|balkon/i, 'sun'], [/flur|diele|hwr|hauswirt|keller/i, 'door'],
]
export function roomIcon(name: string): string {
  const n = tr(name)
  return ROOM_ICONS.find(([rx]) => rx.test(n))?.[1] ?? 'grid'
}

export function GroupIcon({ name, kind, size = 32 }: { name: string; kind: 'room' | 'func'; size?: number }) {
  const [icon, color] = kind === 'func' ? funcIcon(name) : [roomIcon(name), 'var(--blue)']
  return <span className="row-icon" style={{ background: color, width: size, height: size }}><Icon name={icon} /></span>
}
