import { useMemo, useState } from 'react'
import { messageCount, useSnapshot, useVersion } from '../model/store'
import type { Channel } from '../model/types'
import { tr } from '../model/i18n'
import { describe } from '../controls/describe'
import { displayName, fmtNumber } from '../model/kinds'
import { Empty, Screen, Section } from '../ui/kit'
import { Icon } from '../ui/icons'
import { useNav } from '../ui/nav'
import { useSheet, SheetHeader } from '../ui/sheet'
import { TileGrid, favorites, groupChannels, roomIcon, tileWorthy, unassignedSections } from './common'
import { RoomSettingsScreen } from './Groups'
import { MessagesScreen } from './Messages'

export function HomeScreen() {
  const snap = useSnapshot()
  useVersion()
  const nav = useNav()
  const [q, setQ] = useState('')
  const favs = favorites()
  const rooms = snap.rooms.map((r) => ({ r, ch: groupChannels(r) })).filter((x) => x.ch.length)

  const all = useMemo(() => [...snap.channels.values()], [snap.channels])
  const ql = q.trim().toLowerCase()
  const results = ql
    ? all.filter((c) => tileWorthy(c) && [displayName(c), c.n, c.device.n, c.device.t].some((x) => x.toLowerCase().includes(ql)))
    : []
  const loose = unassignedSections()
  const looseCount = loose.reduce((n, x) => n + x.channels.length + (x.extra?.length ?? 0), 0)
  const [showSingles, setShowSingles] = useState(false)

  return (
    <Screen title="Zuhause">
      <div className="search">
        <Icon name="search" size={18} />
        <input placeholder="Geräte suchen" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Geräte suchen" />
        {q && <button onClick={() => setQ('')} aria-label="Suche löschen"><Icon name="x" size={16} /></button>}
      </div>
      {q.trim() ? (
        results.length ? <Section title={`${results.length} Treffer`}><TileGrid channels={results.slice(0, 60)} /></Section> : <Empty icon="search" title="Keine Treffer" text={`Nichts gefunden für „${q}“.`} />
      ) : (
        <>
          <StatusChips />
          {favs.length > 0 && <Section title="Favoriten"><TileGrid channels={favs} /></Section>}
          {rooms.map(({ r, ch }) => (
            <Section key={r.id}
              title={<button style={{ display: 'flex', alignItems: 'center', gap: 4 }} onClick={() => nav.push(<RoomScreen roomId={r.id} />)}>{tr(r.n)}<Icon name="right" size={16} style={{ color: 'var(--label3)' }} /></button>}>
              <TileGrid channels={ch} />
            </Section>
          ))}
          {looseCount > 0 && (
            <>
              {loose.map((x) => (
                <Section key={x.title} title={x.title}>
                  <TileGrid channels={x.channels} />
                  {x.extra && (
                    <>
                      <button className="pill" style={{ margin: '12px auto 0', display: 'flex' }} onClick={() => setShowSingles(!showSingles)}>
                        {showSingles ? 'Einzelne Thermostate ausblenden' : `Einzelne Thermostate anzeigen (${x.extra.length})`}
                      </button>
                      {showSingles && <div style={{ marginTop: 12 }}><TileGrid channels={x.extra} /></div>}
                    </>
                  )}
                </Section>
              ))}
            </>
          )}
          {!rooms.length && !favs.length && !looseCount && <Empty icon="home" title="Noch keine Geräte" text="Lerne Geräte unter System → Geräte anlernen an." />}
        </>
      )}
    </Screen>
  )
}

export function RoomScreen({ roomId }: { roomId: number }) {
  const snap = useSnapshot()
  useVersion()
  const nav = useNav()
  const room = snap.rooms.find((r) => r.id === roomId)
  if (!room) return <Screen title="Raum"><Empty icon="grid" title="Raum nicht gefunden" /></Screen>
  const ch = groupChannels(room)
  return (
    <Screen title={tr(room.n)} right={<button className="pill-btn glass" onClick={() => nav.push(<RoomSettingsScreen kind="room" id={room.id} />)}>Bearbeiten</button>}>
      {room.i && <div className="t-sub c2" style={{ margin: '-6px 4px 16px' }}>{room.i}</div>}
      <RoomSummary channels={ch} />
      {ch.length ? <TileGrid channels={ch} /> : <Empty icon={roomIcon(room.n)} title="Keine Geräte" text="Füge über „Bearbeiten“ Geräte zu diesem Raum hinzu." />}
    </Screen>
  )
}

function RoomSummary({ channels }: { channels: Channel[] }) {
  const temps: number[] = []
  let hum: number | undefined
  for (const c of channels) {
    const v = describe(c)
    if (v.kind === 'thermostat' || v.kind === 'climate') {
      const m = /(-?\d+,\d)°/.exec(v.state)
      if (m) temps.push(Number(m[1].replace(',', '.')))
      const h = /(\d+) %/.exec(v.state)
      if (h && v.kind === 'climate') hum = Number(h[1])
    }
  }
  if (!temps.length) return null
  const avg = temps.reduce((a, b) => a + b, 0) / temps.length
  return (
    <div className="pill-row" style={{ marginBottom: 16 }}>
      <span className="pill glass-thin"><Icon name="thermo" size={16} /> {fmtNumber(avg, 1)}°</span>
      {hum !== undefined && <span className="pill glass-thin"><Icon name="humidity" size={16} /> {hum} %</span>}
    </div>
  )
}

interface ChipDef { key: string; icon: string; color: string; title: string; text: string; channels: Channel[] }

function StatusChips() {
  const snap = useSnapshot()
  useVersion()
  const sheet = useSheet()
  const nav = useNav()
  const chans = [...snap.channels.values()].filter((c) => tileWorthy(c) && c.device.t !== 'HmIP-HEATING')
  const views = chans.map((c) => ({ c, v: describe(c) }))

  const lights = views.filter((x) => (x.v.kind === 'switch' || x.v.kind === 'dimmer') && x.v.icon.startsWith('bulb'))
  const lightsOn = lights.filter((x) => x.v.on)
  const clima = views.filter((x) => x.v.kind === 'thermostat')
  const temps = clima.map((x) => Number(/(-?\d+,\d)°/.exec(x.v.state)?.[1].replace(',', '.'))).filter((n) => Number.isFinite(n))
  const security = views.filter((x) => ['contact', 'handle', 'lock', 'smoke', 'water'].includes(x.v.kind))
  const open = security.filter((x) => x.v.on)
  const shutters = views.filter((x) => x.v.kind === 'shutter' || x.v.kind === 'blind')
  const shuttersOpen = shutters.filter((x) => x.v.on)
  const plugs = views.filter((x) => x.v.kind === 'switch' && !x.v.icon.startsWith('bulb'))
  const msgs = messageCount(snap)

  const chips: ChipDef[] = []
  if (msgs) chips.push({ key: 'msg', icon: 'warn', color: 'var(--red)', title: 'Meldungen', text: `${msgs} offen`, channels: [] })
  if (clima.length) chips.push({ key: 'clima', icon: 'thermo', color: 'var(--orange)', title: 'Klima', text: temps.length ? (Math.min(...temps) === Math.max(...temps) ? `${fmtNumber(temps[0], 1)}°` : `${fmtNumber(Math.min(...temps), 1)}–${fmtNumber(Math.max(...temps), 1)}°`) : '–', channels: clima.map((x) => x.c) })
  if (lights.length) chips.push({ key: 'light', icon: 'bulbOn', color: 'var(--yellow)', title: 'Licht', text: lightsOn.length ? `${lightsOn.length} an` : 'Alle aus', channels: lights.map((x) => x.c) })
  if (security.length) chips.push({ key: 'sec', icon: open.length ? 'windowOpen' : 'lock', color: open.length ? 'var(--orange)' : 'var(--green)', title: 'Sicherheit', text: open.length ? `${open.length} offen` : 'Alles zu', channels: security.map((x) => x.c) })
  if (shutters.length) chips.push({ key: 'shut', icon: 'shutter', color: 'var(--blue)', title: 'Rollläden', text: shuttersOpen.length ? `${shuttersOpen.length} offen` : 'Alle zu', channels: shutters.map((x) => x.c) })
  if (plugs.length) chips.push({ key: 'plug', icon: 'plugOn', color: 'var(--green)', title: 'Steckdosen', text: `${plugs.filter((x) => x.v.on).length} an`, channels: plugs.map((x) => x.c) })
  if (!chips.length) return null

  const openChip = (c: ChipDef) => {
    if (c.key === 'msg') return nav.push(<MessagesScreen />)
    sheet.open((close) => (
      <>
        <SheetHeader title={c.title} subtitle={c.text} onClose={close} />
        <div className="sheet-body"><TileGrid channels={c.channels} /></div>
      </>
    ))
  }

  return (
    <div className="chips">
      {chips.map((c) => (
        <button key={c.key} className="chip glass" onClick={() => openChip(c)}>
          <span className="chip-icon" style={{ background: c.color }}><Icon name={c.icon} /></span>
          <span className="chip-text"><b>{c.title}</b><span>{c.text}</span></span>
        </button>
      ))}
    </div>
  )
}
