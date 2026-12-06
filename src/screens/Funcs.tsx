import { useSnapshot, useVersion } from '../model/store'
import { tr } from '../model/i18n'
import { describe } from '../controls/describe'
import { Empty, List, Row, Screen, Section } from '../ui/kit'
import { useNav } from '../ui/nav'
import { TileGrid, funcIcon, groupChannels, roomName } from './common'
import { RoomSettingsScreen } from './Groups'
import type { Channel } from '../model/types'

export function FuncsScreen() {
  const snap = useSnapshot()
  useVersion()
  const nav = useNav()
  const funcs = snap.funcs.map((f) => ({ f, ch: groupChannels(f) }))
  const used = funcs.filter((x) => x.ch.length)
  const unused = funcs.filter((x) => !x.ch.length)
  return (
    <Screen title="Gewerke">
      {used.length ? (
        <Section>
          <List>
            {used.map(({ f, ch }) => {
              const active = ch.map(describe).filter((v) => v.on).length
              return (
                <Row key={f.id} icon={funcIcon(f.n)[0]} iconBg={funcIcon(f.n)[1]} title={tr(f.n)} subtitle={`${ch.length} ${ch.length === 1 ? 'Gerät' : 'Geräte'}${active ? ` · ${active} aktiv` : ''}`}
                  chevron onClick={() => nav.push(<FuncScreen funcId={f.id} />)} />
              )
            })}
          </List>
        </Section>
      ) : <Empty icon="layers" title="Keine Gewerke belegt" text="Ordne Geräte in den Kanaleinstellungen einem Gewerk zu." />}
      {unused.length > 0 && (
        <Section title="Ohne Geräte">
          <List>
            {unused.map(({ f }) => <Row key={f.id} icon={funcIcon(f.n)[0]} iconBg="var(--fill)" title={tr(f.n)} chevron onClick={() => nav.push(<FuncScreen funcId={f.id} />)} />)}
          </List>
        </Section>
      )}
    </Screen>
  )
}

export function FuncScreen({ funcId }: { funcId: number }) {
  const snap = useSnapshot()
  useVersion()
  const nav = useNav()
  const f = snap.funcs.find((x) => x.id === funcId)
  if (!f) return <Screen title="Gewerk"><Empty icon="layers" title="Nicht gefunden" /></Screen>
  const ch = groupChannels(f)

  const byRoom = new Map<string, Channel[]>()
  for (const c of ch) {
    const key = c.rooms.length ? roomName(c.rooms[0]) : 'Ohne Raum'
    byRoom.set(key, [...(byRoom.get(key) ?? []), c])
  }
  return (
    <Screen title={tr(f.n)} right={<button className="pill-btn glass" onClick={() => nav.push(<RoomSettingsScreen kind="func" id={f.id} />)}>Bearbeiten</button>}>
      {ch.length ? [...byRoom.entries()].sort((a, b) => a[0].localeCompare(b[0], 'de')).map(([room, list]) => (
        <Section key={room} title={room}><TileGrid channels={list} /></Section>
      )) : <Empty icon="layers" title="Keine Geräte" text="Füge über „Bearbeiten“ Geräte hinzu." />}
    </Screen>
  )
}
