import { useCallback, useEffect, useState } from 'react'
import { ccu } from '../api/ccu'
import { store } from '../model/store'
import { List, Row, Screen, Section, Segmented, Spinner, Switch, Empty } from '../ui/kit'
import { useNav } from '../ui/nav'
import { useConfirm } from '../ui/sheet'
import { toast, toastError } from '../ui/toast'

type Sec = Awaited<ReturnType<typeof ccu.getSecurity>>

export function SettingsScreen() {
  const nav = useNav()
  const confirm = useConfirm()
  const [sec, setSec] = useState<Sec | null>(null)
  const load = useCallback(() => { ccu.getSecurity().then(setSec).catch(toastError) }, [])
  useEffect(() => { load() }, [load])
  const run = async (fn: () => Promise<unknown>, ok: string) => { try { await fn(); toast(ok); load() } catch (e) { toastError(e) } }

  return (
    <Screen title="Systemsteuerung">
      {!sec && <div style={{ display: 'grid', placeItems: 'center', padding: 40 }}><Spinner /></div>}
      {sec && (
        <>
          <Section title="Sicherheit" footer="Die Authentifizierung schützt die Programmierschnittstellen (XML-RPC). Eingeschaltet brauchen andere Systeme wie Home Assistant Benutzername und Passwort.">
            <List>
              <Row title="SSH-Zugang" subtitle="Konsolenzugriff auf die Zentrale" right={<Switch on={sec.ssh} label="SSH" onChange={(v) => run(() => ccu.setSSH(v), v ? 'SSH eingeschaltet' : 'SSH ausgeschaltet')} />} />
              <Row title="Authentifizierung" subtitle="Für XML-RPC und Skript-Schnittstelle" right={<Switch on={sec.auth} label="Authentifizierung" onChange={async (v) => {
                if (await confirm({ title: v ? 'Authentifizierung einschalten?' : 'Authentifizierung ausschalten?', message: v ? 'Angebundene Systeme (z. B. Home Assistant, ioBroker) brauchen danach Zugangsdaten.' : 'Die Schnittstellen sind dann ohne Passwort erreichbar.', confirm: v ? 'Einschalten' : 'Ausschalten', destructive: !v }))
                  run(() => ccu.setAuth(v), 'Gespeichert')
              }} />} />
              <Row title="HTTPS-Weiterleitung" subtitle="Aufrufe über http automatisch auf https umleiten" right={<Switch on={sec.https} label="HTTPS" onChange={(v) => run(() => ccu.setHttpsRedirect(v), 'Gespeichert')} />} />
            </List>
          </Section>
          {sec.firewall && <FirewallSection fw={sec.firewall} onSaved={load} />}
          {sec.led && (
            <Section title="Info-LED der Zentrale">
              <List>
                <Row title="Bei Servicemeldungen leuchten" right={<Switch on={sec.led.serviceLedOn} label="Service-LED" onChange={(v) => run(() => ccu.setInfoLed(v, sec.led!.alarmLedOn), 'Gespeichert')} />} />
                <Row title="Bei Alarmmeldungen leuchten" right={<Switch on={sec.led.alarmLedOn} label="Alarm-LED" onChange={(v) => run(() => ccu.setInfoLed(sec.led!.serviceLedOn, v), 'Gespeichert')} />} />
              </List>
            </Section>
          )}
        </>
      )}
      <Section title="Wartung">
        <List>
          <Row icon="sparkle" iconBg="var(--indigo)" title="Geräte-Firmware" subtitle="Updates für angelernte Geräte" chevron onClick={() => nav.push(<FirmwareScreen />)} />
          <Row icon="inbox" iconBg="var(--blue)" title="Backup herunterladen" subtitle="Komplette Konfiguration als .sbk-Datei" chevron onClick={() => { window.location.href = ccu.sessionUrl('/config/cp_security.cgi?action=create_backup') }} />
          <Row icon="refresh" iconBg="var(--orange)" title="Logikschicht neu starten" subtitle="ReGa – Programme und Variablen werden neu geladen" onClick={async () => {
            if (await confirm({ title: 'Logikschicht neu starten?', message: 'Dauert etwa eine Minute. Die App verbindet sich danach neu.', confirm: 'Neu starten' })) { await ccu.restartReGa(); toast('Neustart läuft …', 'info') }
          }} />
          <Row icon="power" iconBg="var(--red)" title="Zentrale neu starten" onClick={async () => {
            if (await confirm({ title: 'Zentrale neu starten?', message: 'Die CCU3 ist für einige Minuten nicht erreichbar.', confirm: 'Neu starten', destructive: true })) {
              try { await fetch(ccu.sessionUrl('/config/cp_maintenance.cgi?action=reboot'), { cache: 'no-store' }) } catch {}
              toast('Die Zentrale startet neu …', 'info')
            }
          }} />
        </List>
      </Section>
      <Section>
        <List><Row icon="link" iconBg="var(--label2)" title="Klassische Systemsteuerung" chevron onClick={() => window.open(ccu.sessionUrl('/pages/index.htm'), '_blank')} /></List>
      </Section>
    </Screen>
  )
}

const ACCESS = [{ value: 'full', label: 'Voll' }, { value: 'restricted', label: 'Eingeschränkt' }, { value: 'none', label: 'Kein' }]
const SERVICE_NAME: Record<string, string> = { XMLRPC: 'Programmierschnittstellen (XML-RPC)', REGA: 'Skript-Schnittstelle (ReGa)', SNMP: 'SNMP', NEOSERVER: 'Mediola NEO Server' }

function FirewallSection({ fw, onSaved }: { fw: NonNullable<Sec['firewall']>; onSaved: () => void }) {
  const [mode, setMode] = useState(fw.mode)
  const [services, setServices] = useState(fw.services.map((s) => ({ id: s.id, access: s.access })))
  const [ips, setIps] = useState(fw.ips.join('\n'))
  const [busy, setBusy] = useState(false)
  const dirty = mode !== fw.mode || ips !== fw.ips.join('\n') || services.some((s) => fw.services.find((x) => x.id === s.id)?.access !== s.access)
  const save = async () => {
    setBusy(true)
    try { await ccu.setFirewall({ services, ips: ips.split(/[\s,;]+/).filter(Boolean), userports: fw.userports, mode }); toast('Firewall gespeichert'); onSaved() } catch (e) { toastError(e) } finally { setBusy(false) }
  }
  return (
    <Section title="Firewall" footer="„Eingeschränkt“ erlaubt nur Zugriffe aus den unten genannten Netzen (z. B. 192.168.178.0/24). Die Weboberfläche bleibt immer erreichbar.">
      <div style={{ marginBottom: 12 }}>
        <Segmented value={mode} onChange={setMode} options={[{ value: 'RESTRICTIVE', label: 'Ports blockiert' }, { value: 'MOST_OPEN', label: 'Ports offen' }]} />
      </div>
      <List>
        {services.map((s, i) => (
          <div key={s.id} className="row" style={{ display: 'block' }}>
            <div className="t-sub" style={{ marginBottom: 8 }}>{SERVICE_NAME[s.id] ?? s.id}</div>
            <Segmented value={s.access} onChange={(v) => setServices(services.map((x, j) => (j === i ? { ...x, access: v } : x)))} options={ACCESS} />
          </div>
        ))}
        <label className="row" style={{ display: 'block' }}>
          <div className="t-sub" style={{ marginBottom: 6 }}>Erlaubte Netze (eingeschränkter Zugriff)</div>
          <textarea className="field" rows={3} value={ips} onChange={(e) => setIps(e.target.value)} style={{ fontFamily: 'ui-monospace, Menlo, monospace', fontSize: '0.82rem' }} />
        </label>
      </List>
      {dirty && <button className="pill-btn tint" style={{ width: '100%', justifyContent: 'center', height: 48, borderRadius: 24, marginTop: 12 }} disabled={busy} onClick={save}>{busy ? <Spinner /> : 'Firewall sichern'}</button>}
    </Section>
  )
}

function FirmwareScreen() {
  const [list, setList] = useState<{ iface: string; address: string; type: string; firmware: string; available: string; state: string }[] | null>(null)
  const load = useCallback(async () => {
    const per = await Promise.all((await ccu.linkInterfaces()).map(async (iface) => {
      try {
        return (await ccu.deviceDescriptions(iface)).filter((d) => d.children && !d.parent)
          .map((d) => ({ iface, address: d.address, type: d.type, firmware: d.firmware ?? '', available: d.availableFirmware ?? '', state: d.firmwareUpdateState ?? '' }))
      } catch { return [] }
    }))
    setList(per.flat())
  }, [])
  useEffect(() => { load() }, [load])
  const devName = (a: string) => store.snap.devices.find((d) => d.a === a)?.n ?? a
  const updates = (list ?? []).filter((d) => d.available && d.available !== d.firmware && d.available !== '0.0.0')
  return (
    <Screen title="Geräte-Firmware" right={<button className="pill-btn glass" onClick={async () => { for (const i of await ccu.linkInterfaces()) await ccu.refreshFirmwareList(i); setList(null); load() }}>Prüfen</button>}>
      {!list && <div style={{ display: 'grid', placeItems: 'center', padding: 40 }}><Spinner /></div>}
      {list && (
        <>
          <Section title={updates.length ? `${updates.length} Update${updates.length > 1 ? 's' : ''} verfügbar` : 'Alles aktuell'}
            footer="Batteriegeräte übernehmen die Firmware in mehreren Schritten; das kann einige Stunden dauern.">
            {updates.length ? (
              <List>
                {updates.map((d) => (
                  <Row key={d.address} icon="sparkle" iconBg="var(--indigo)" title={devName(d.address)} subtitle={`${d.type} · ${d.firmware} → ${d.available}${d.state ? ' · ' + d.state.replace(/_/g, ' ').toLowerCase() : ''}`}
                    right={<button className="pill sel" onClick={async () => { try { await ccu.updateDeviceFirmware(d.iface, d.address); toast('Update gestartet'); load() } catch (e) { toastError(e) } }}>Aktualisieren</button>} />
                ))}
              </List>
            ) : <Empty icon="check" title="Alle Geräte sind aktuell" />}
          </Section>
          <Section title="Alle Geräte">
            <List>{list.sort((a, b) => devName(a.address).localeCompare(devName(b.address), 'de')).map((d) => <Row key={d.address} title={devName(d.address)} subtitle={d.type} detail={d.firmware || '–'} />)}</List>
          </Section>
        </>
      )}
    </Screen>
  )
}
