import { useEffect, useRef, useState } from 'react'
import { useSnapshot } from '../model/store'
import { deviceTypeName } from '../model/i18n'
import { ccu } from '../api/ccu'
import { List, Row, Screen, Section, Segmented } from '../ui/kit'
import { Icon } from '../ui/icons'
import { useSheet } from '../ui/sheet'
import { toast, toastError } from '../ui/toast'
import { NameSheet } from './Groups'
import { deviceImage } from './Devices'

export function PairingScreen() {
  const snap = useSnapshot()
  const sheet = useSheet()
  const [iface, setIface] = useState<'HmIP-RF' | 'BidCos-RF'>('HmIP-RF')
  const [left, setLeft] = useState(0)
  const [total, setTotal] = useState(60)
  const [local, setLocal] = useState(false)
  const [sgtin, setSgtin] = useState('')
  const [key, setKey] = useState('')
  const timer = useRef<number | null>(null)
  const startCount = useRef(snap.devices.filter((d) => !d.r).length)
  const inbox = snap.devices.filter((d) => !d.r)

  const stopTimer = () => { if (timer.current) clearInterval(timer.current); timer.current = null }
  useEffect(() => () => stopTimer(), [])

  useEffect(() => {
    if (!left) return
    const t = window.setInterval(() => ccu.reload().catch(() => {}), 5000)
    return () => clearInterval(t)
  }, [left > 0])

  useEffect(() => {
    if (inbox.length > startCount.current) {
      toast('Neues Gerät gefunden')
      startCount.current = inbox.length
    }
  }, [inbox.length])

  const start = async () => {
    try {
      if (local && iface === 'HmIP-RF') await ccu.installModeLocal(iface, sgtin, key, 60)
      else await ccu.installMode(iface, true, 60)
      setTotal(60); setLeft(60)
      stopTimer()
      timer.current = window.setInterval(async () => {
        try {
          const r = await ccu.getInstallMode(iface)
          setLeft(r)
          if (r <= 0) { stopTimer(); ccu.reload().catch(() => {}) }
        } catch {}
      }, 1000)
    } catch (e) { toastError(e) }
  }
  const stop = async () => {
    stopTimer(); setLeft(0)
    try { await ccu.installMode(iface, false) } catch (e) { toastError(e) }
  }

  const R = 70, C = 2 * Math.PI * R
  return (
    <Screen title="Geräte anlernen">
      <div style={{ marginBottom: 18 }}>
        <Segmented value={iface} onChange={(v) => { if (!left) setIface(v) }} options={[{ value: 'HmIP-RF', label: 'Homematic IP' }, { value: 'BidCos-RF', label: 'Homematic' }]} />
      </div>
      <div style={{ display: 'grid', placeItems: 'center', margin: '10px 0 22px' }}>
        <button onClick={left ? stop : start} style={{ position: 'relative', width: 168, height: 168 }} aria-label={left ? 'Anlernen beenden' : 'Anlernen starten'}>
          <svg viewBox="0 0 168 168" style={{ position: 'absolute', inset: 0, transform: 'rotate(-90deg)' }}>
            <circle cx="84" cy="84" r={R} stroke="var(--fill2)" strokeWidth="10" fill="none" />
            <circle cx="84" cy="84" r={R} stroke="var(--blue)" strokeWidth="10" fill="none" strokeLinecap="round"
              strokeDasharray={C} strokeDashoffset={C * (1 - left / total)} style={{ transition: 'stroke-dashoffset 1s linear' }} />
          </svg>
          <div className="glass" style={{ position: 'absolute', inset: 18, borderRadius: '50%', display: 'grid', placeItems: 'center' }}>
            {left ? (
              <div><div className="big-value rounded" style={{ fontSize: '2.6rem' }}>{left}</div><div className="t-foot c2">Sekunden · Stopp</div></div>
            ) : (
              <div style={{ color: 'var(--blue)' }}><Icon name="antenna" size={40} /><div className="t-headline">Starten</div></div>
            )}
          </div>
        </button>
      </div>
      <Section footer={iface === 'HmIP-RF'
        ? 'Starte den Anlernmodus und versetze das Gerät danach in den Anlernmodus (meist Batterie einlegen oder Taste lang drücken). Ohne Internetverbindung der Zentrale: SGTIN und KEY vom Aufkleber eingeben.'
        : 'Starte den Anlernmodus und drücke danach die Anlerntaste am Gerät.'}>
        {iface === 'HmIP-RF' && (
          <List>
            <Row title="Mit SGTIN und KEY anlernen" right={<button role="switch" aria-checked={local} className={'switch' + (local ? ' on' : '')} onClick={() => setLocal(!local)} />} />
            {local && <>
              <label className="row"><span style={{ width: 70 }}>SGTIN</span><input className="field" value={sgtin} onChange={(e) => setSgtin(e.target.value)} placeholder="3014-F711-A000-…" autoCapitalize="characters" /></label>
              <label className="row"><span style={{ width: 70 }}>KEY</span><input className="field" value={key} onChange={(e) => setKey(e.target.value)} placeholder="Schlüssel vom Aufkleber" autoCapitalize="characters" /></label>
            </>}
          </List>
        )}
      </Section>
      <Section title={`Posteingang${inbox.length ? ` (${inbox.length})` : ''}`} footer="Neu angelernte Geräte landen hier. Mit „Fertig“ übernimmst du sie in die Zentrale.">
        {inbox.length ? (
          <List>
            {inbox.map((d) => (
              <Row key={d.id} img={deviceImage(d.t)} icon={deviceImage(d.t) ? undefined : 'inbox'} iconBg="var(--blue)" title={d.n} subtitle={deviceTypeName(d.t) || d.t}
                right={<span style={{ display: 'flex', gap: 8 }}>
                  <button className="pill" onClick={() => sheet.open((c) => <NameSheet close={c} title="Gerät benennen" initial={d.n} onSave={(n) => ccu.rename(d.id, n)} />)}>Name</button>
                  <button className="pill sel" onClick={() => ccu.deviceReady(d.id).then(() => toast('Gerät übernommen')).catch(toastError)}>Fertig</button>
                </span>} />
            ))}
          </List>
        ) : <List><Row title="Keine neuen Geräte" subtitle="Der Posteingang ist leer." /></List>}
      </Section>
    </Screen>
  )
}
