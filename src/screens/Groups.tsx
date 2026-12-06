import { useState } from 'react'
import { useSnapshot } from '../model/store'
import { tr } from '../model/i18n'
import { kindOf } from '../model/kinds'
import { ccu } from '../api/ccu'
import { Empty, List, Row, Screen, Section, Segmented } from '../ui/kit'
import { Icon } from '../ui/icons'
import { useNav } from '../ui/nav'
import { useConfirm, useSheet, SheetHeader } from '../ui/sheet'
import { toast, toastError } from '../ui/toast'
import { funcIcon, roomIcon } from './common'
import { RoomScreen } from './Home'
import { FuncScreen } from './Funcs'

export function GroupsScreen() {
  const snap = useSnapshot()
  const nav = useNav()
  const sheet = useSheet()
  const [kind, setKind] = useState<'room' | 'func'>('room')
  const list = (kind === 'room' ? snap.rooms : snap.funcs).slice().sort((a, b) => tr(a.n).localeCompare(tr(b.n), 'de'))
  return (
    <Screen title="Räume & Gewerke" right={
      <button className="circle-btn glass" aria-label="Neu" onClick={() => sheet.open((c) => <NameSheet close={c} title={kind === 'room' ? 'Neuer Raum' : 'Neues Gewerk'} initial="" onSave={async (n) => { await ccu.createGroup(kind, n); toast('Angelegt') }} />)}>
        <Icon name="plus" size={22} />
      </button>}>
      <div style={{ marginBottom: 18 }}>
        <Segmented value={kind} onChange={setKind} options={[{ value: 'room', label: 'Räume' }, { value: 'func', label: 'Gewerke' }]} />
      </div>
      <Section>
        <List>
          {list.map((g) => {
            const [icon, color] = kind === 'func' ? funcIcon(g.n) : [roomIcon(g.n), 'var(--blue)']
            return <Row key={g.id} icon={icon} iconBg={color} title={tr(g.n)} detail={g.c.length} chevron onClick={() => nav.push(<RoomSettingsScreen kind={kind} id={g.id} />)} />
          })}
        </List>
      </Section>
    </Screen>
  )
}

export function RoomSettingsScreen({ kind, id }: { kind: 'room' | 'func'; id: number }) {
  const snap = useSnapshot()
  const nav = useNav()
  const sheet = useSheet()
  const confirm = useConfirm()
  const [q, setQ] = useState('')
  const g = (kind === 'room' ? snap.rooms : snap.funcs).find((x) => x.id === id)
  if (!g) return <Screen title="Bearbeiten"><Empty icon="grid" title="Nicht gefunden" /></Screen>
  const members = new Set(g.c)
  const candidates = [...snap.channels.values()]
    .filter((c) => c.device.r && kindOf(c) !== 'maintenance' && (!q || c.n.toLowerCase().includes(q.toLowerCase())))
    .sort((a, b) => Number(members.has(b.id)) - Number(members.has(a.id)) || a.n.localeCompare(b.n, 'de'))

  const toggle = async (chId: number, add: boolean) => {
    try {
      await ccu.groupMember(g.id, chId, add)
      await ccu.reload()
    } catch (e) { toastError(e) }
  }

  return (
    <Screen title={tr(g.n)} right={<button className="pill-btn glass" onClick={() => nav.push(kind === 'room' ? <RoomScreen roomId={g.id} /> : <FuncScreen funcId={g.id} />)}>Anzeigen</button>}>
      <Section>
        <List>
          <Row title="Name" detail={tr(g.n)} chevron onClick={() => sheet.open((c) => <NameSheet close={c} title="Umbenennen" initial={tr(g.n)} onSave={(n) => ccu.rename(g.id, n)} />)} />
        </List>
      </Section>
      <Section title="Kanäle" footer="Häkchen = Kanal gehört dazu. Tippen zum Hinzufügen oder Entfernen.">
        <div className="search"><Icon name="search" size={18} /><input placeholder="Kanäle filtern" value={q} onChange={(e) => setQ(e.target.value)} /></div>
        <List>
          {candidates.slice(0, 200).map((c) => (
            <Row key={c.id} title={c.n} subtitle={`${c.device.t} · ${c.a}`} onClick={() => toggle(c.id, !members.has(c.id))}
              right={<span style={{ width: 24, height: 24, borderRadius: 12, display: 'grid', placeItems: 'center', background: members.has(c.id) ? 'var(--blue)' : 'transparent', boxShadow: members.has(c.id) ? 'none' : 'inset 0 0 0 1.5px var(--label3)', color: '#fff' }}>{members.has(c.id) && <Icon name="check" size={15} />}</span>} />
          ))}
        </List>
      </Section>
      <Section>
        <List>
          <Row title={kind === 'room' ? 'Raum löschen' : 'Gewerk löschen'} destructive onClick={async () => {
            if (await confirm({ title: `„${tr(g.n)}“ löschen?`, message: 'Die Geräte bleiben erhalten, nur die Zuordnung entfällt.', confirm: 'Löschen', destructive: true })) {
              try { await ccu.deleteGroup(kind, g.id); toast('Gelöscht'); nav.pop() } catch (e) { toastError(e) }
            }
          }} />
        </List>
      </Section>
    </Screen>
  )
}

export function NameSheet({ close, title, initial, onSave }: { close: () => void; title: string; initial: string; onSave: (name: string) => Promise<unknown> }) {
  const [name, setName] = useState(initial)
  const [busy, setBusy] = useState(false)
  const save = async () => {
    const n = name.trim()
    if (!n) return
    setBusy(true)
    try { await onSave(n); close() } catch (e) { toastError(e) } finally { setBusy(false) }
  }
  return (
    <>
      <SheetHeader title={title} onClose={close} />
      <div className="sheet-body">
        <form onSubmit={(e) => { e.preventDefault(); save() }}>
          <List><label className="row"><input className="field" value={name} onChange={(e) => setName(e.target.value)} autoFocus placeholder="Name" /></label></List>
          <button className="pill-btn tint" type="submit" disabled={busy} style={{ width: '100%', justifyContent: 'center', height: 52, borderRadius: 26, marginTop: 18 }}>Sichern</button>
        </form>
      </div>
    </>
  )
}
