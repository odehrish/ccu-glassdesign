import { useCallback, useEffect, useMemo, useState } from 'react'
import { ccu } from '../api/ccu'
import { displayName } from '../model/kinds'
import { latin1Safe } from '../api/rpc'
import { store, useSnapshot } from '../model/store'
import { Empty, List, Row, Screen, Section, Spinner } from '../ui/kit'
import { Icon } from '../ui/icons'
import { useNav } from '../ui/nav'
import { SheetHeader, useConfirm, useSheet } from '../ui/sheet'
import { toast, toastError } from '../ui/toast'
import { ParamsScreen } from './Devices'
import { NameSheet } from './Groups'

interface Link { iface: string; name: string; description: string; sender: string; receiver: string; flags: number }

const chByAddr = (a: string) => [...store.snap.channels.values()].find((c) => c.a === a)
const label = (a: string) => { const c = chByAddr(a); return c ? displayName(c) : a }

export function LinksScreen() {
  const nav = useNav()
  const sheet = useSheet()
  const [links, setLinks] = useState<Link[] | null>(null)
  const [err, setErr] = useState<string | null>(null)
  const [q, setQ] = useState('')
  const load = useCallback(() => { ccu.links().then(setLinks).catch((e) => setErr(e instanceof Error ? e.message : String(e))) }, [])
  useEffect(() => { load() }, [load])
  const list = (links ?? []).filter((l) => !q || [l.name, label(l.sender), label(l.receiver)].join(' ').toLowerCase().includes(q.toLowerCase()))
  return (
    <Screen title="Direktverknüpfungen" right={<button className="circle-btn glass" aria-label="Neue Verknüpfung" onClick={() => sheet.open((c) => <NewLinkSheet close={c} onDone={(l) => { setLinks((cur) => [...(cur ?? []), l]); setTimeout(load, 1500) }} />)}><Icon name="plus" size={22} /></button>}>
      {err && <Empty icon="warn" title="Nicht ladbar" text={err} />}
      {!links && !err && <div style={{ display: 'grid', placeItems: 'center', padding: 40 }}><Spinner /></div>}
      {links && (
        <>
          <div className="search"><Icon name="search" size={18} /><input placeholder="Verknüpfungen filtern" value={q} onChange={(e) => setQ(e.target.value)} /></div>
          {list.length ? (
            <List>
              {list.map((l) => (
                <Row key={`${l.sender}>${l.receiver}`} icon="link" iconBg="var(--indigo)" title={l.name || `${label(l.sender)} → ${label(l.receiver)}`}
                  subtitle={`${label(l.sender)} → ${label(l.receiver)}`} chevron onClick={() => nav.push(<LinkScreen link={l} onChanged={load} />)} />
              ))}
            </List>
          ) : <Empty icon="link" title="Keine Direktverknüpfungen" text="Lege mit + eine neue Verknüpfung an, z. B. Taster → Licht." />}
        </>
      )}
    </Screen>
  )
}

function LinkScreen({ link, onChanged }: { link: Link; onChanged: () => void }) {
  const nav = useNav()
  const sheet = useSheet()
  const confirm = useConfirm()
  const [l, setL] = useState(link)
  return (
    <Screen title={l.name || 'Verknüpfung'}>
      <Section>
        <List>
          <Row title="Name" detail={l.name || '–'} chevron onClick={() => sheet.open((c) => (
            <NameSheet close={c} title="Verknüpfung benennen" initial={l.name} onSave={async (n) => { await ccu.setLinkInfo(l.iface, l.sender, l.receiver, n, l.description); setL({ ...l, name: n }); onChanged() }} />
          ))} />
          <Row icon="button" iconBg="var(--indigo)" title={label(l.sender)} subtitle={`Sender · ${l.sender}`} />
          <Row icon="bulb" iconBg="var(--green)" title={label(l.receiver)} subtitle={`Empfänger · ${l.receiver}`} />
        </List>
      </Section>
      <Section title="Verhalten des Empfängers" footer="Profilparameter der Verknüpfung (Expertenansicht). Zeiten in Sekunden; leeres Feld bedeutet „unendlich“.">
        <ParamsScreen iface={l.iface} address={l.receiver} paramsetKey={l.sender} title="" embedded />
      </Section>
      <Section>
        <List>
          <Row title="Verknüpfung löschen" destructive onClick={async () => {
            if (!(await confirm({ title: 'Verknüpfung löschen?', message: `${label(l.sender)} → ${label(l.receiver)}`, confirm: 'Löschen', destructive: true }))) return
            try { await ccu.removeLink(l.iface, l.sender, l.receiver); toast('Verknüpfung gelöscht'); onChanged(); nav.pop() } catch (e) { toastError(e) }
          }} />
        </List>
      </Section>
    </Screen>
  )
}

type Desc = Awaited<ReturnType<typeof ccu.deviceDescriptions>>[number]

function NewLinkSheet({ close, onDone }: { close: () => void; onDone: (l: Link) => void }) {
  const snap = useSnapshot()
  const [descs, setDescs] = useState<Record<string, Desc & { iface: string }> | null>(null)
  const [sender, setSender] = useState<string | null>(null)
  const [receiver, setReceiver] = useState<string | null>(null)
  const [name, setName] = useState('')
  const [busy, setBusy] = useState(false)
  const [q, setQ] = useState('')

  useEffect(() => {
    (async () => {
      const out: Record<string, Desc & { iface: string }> = {}
      const per = await Promise.all((await ccu.linkInterfaces()).map(async (iface) => ({ iface, list: await ccu.deviceDescriptions(iface).catch(() => [] as Desc[]) })))
      for (const { iface, list } of per) for (const d of list) out[d.address] = { ...d, iface }
      setDescs(out)
    })()
  }, [])

  const known = (a: string) => { const c = snap.channels.get([...snap.channels.values()].find((x) => x.a === a)?.id ?? -1); return c && c.device.r ? c : undefined }
  const senders = useMemo(() => Object.values(descs ?? {}).filter((d) => d.linkSourceRoles?.length && known(d.address)), [descs])
  const s = sender ? descs?.[sender] : undefined
  const receivers = useMemo(() => !s ? [] : Object.values(descs ?? {}).filter((d) => d.iface === s.iface && d.address !== s.address && known(d.address)
    && (d.linkTargetRoles ?? []).some((r) => (s.linkSourceRoles ?? []).includes(r))), [descs, s])
  const filt = (list: Desc[]) => list.filter((d) => !q || label(d.address).toLowerCase().includes(q.toLowerCase())).sort((a, b) => label(a.address).localeCompare(label(b.address), 'de'))

  const create = async () => {
    if (!s || !receiver) return
    setBusy(true)
    try {
      const n = latin1Safe(name || `${label(s.address)} → ${label(receiver)}`)
      await ccu.addLink(s.iface, s.address, receiver, n)
      toast('Verknüpfung angelegt – das Gerät übernimmt sie bei der nächsten Kommunikation')
      onDone({ iface: s.iface, name: n, description: '', sender: s.address, receiver, flags: 0 }); close()
    } catch (e) { toastError(e) } finally { setBusy(false) }
  }

  return (
    <>
      <SheetHeader title="Neue Verknüpfung" subtitle={!sender ? 'Schritt 1: Sender wählen' : !receiver ? 'Schritt 2: Empfänger wählen' : 'Schritt 3: Benennen'} onClose={close} />
      <div className="sheet-body">
        {!descs && <div style={{ display: 'grid', placeItems: 'center', padding: 40 }}><Spinner /></div>}
        {descs && !sender && (
          <>
            <div className="search"><Icon name="search" size={18} /><input placeholder="Sender suchen (Taster, Melder …)" value={q} onChange={(e) => setQ(e.target.value)} /></div>
            <List>{filt(senders).map((d) => <Row key={d.address} title={label(d.address)} subtitle={`${d.type} · ${d.address}`} chevron onClick={() => { setSender(d.address); setQ('') }} />)}</List>
            {!senders.length && <Empty icon="link" title="Keine verknüpfbaren Sender" />}
          </>
        )}
        {descs && sender && !receiver && (
          <>
            <List><Row title={label(sender)} subtitle="Sender" detail="Ändern" onClick={() => setSender(null)} /></List>
            <div style={{ height: 14 }} />
            <div className="search"><Icon name="search" size={18} /><input placeholder="Empfänger suchen" value={q} onChange={(e) => setQ(e.target.value)} /></div>
            <List>{filt(receivers).map((d) => <Row key={d.address} title={label(d.address)} subtitle={`${d.type} · ${d.address}`} chevron onClick={() => setReceiver(d.address)} />)}</List>
            {!receivers.length && <Empty icon="link" title="Kein passender Empfänger" text="Dieser Sender lässt sich mit keinem angelernten Gerät direkt verknüpfen." />}
          </>
        )}
        {sender && receiver && (
          <>
            <List>
              <Row title={label(sender)} subtitle="Sender" detail="Ändern" onClick={() => { setSender(null); setReceiver(null) }} />
              <Row title={label(receiver)} subtitle="Empfänger" detail="Ändern" onClick={() => setReceiver(null)} />
              <label className="row"><span style={{ width: 80 }}>Name</span><input className="field" value={name} onChange={(e) => setName(e.target.value)} placeholder={`${label(sender)} → ${label(receiver)}`} /></label>
            </List>
            <button className="pill-btn tint" disabled={busy} onClick={create} style={{ width: '100%', justifyContent: 'center', height: 52, borderRadius: 26, marginTop: 18 }}>{busy ? <Spinner /> : 'Verknüpfung anlegen'}</button>
            <div className="t-foot c2" style={{ marginTop: 10 }}>Danach kannst du das Verhalten (z. B. kurzer Tastendruck = umschalten) in der Verknüpfung einstellen.</div>
          </>
        )}
      </div>
    </>
  )
}
