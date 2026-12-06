import { useEffect, useState } from 'react'
import { messageCount, useSnapshot } from '../model/store'
import { IFACE_LABEL } from '../model/i18n'
import { ccu } from '../api/ccu'
import { List, Row, Screen, Section } from '../ui/kit'
import { Icon } from '../ui/icons'
import { useNav } from '../ui/nav'
import { useConfirm } from '../ui/sheet'
import { toast, toastError } from '../ui/toast'
import { MessagesScreen } from './Messages'
import { DevicesScreen } from './Devices'
import { PairingScreen } from './Pairing'
import { GroupsScreen } from './Groups'
import { AppearanceScreen } from './Appearance'
import { DiagnoseScreen } from './Diagnose'
import { LinksScreen } from './Links'
import { SettingsScreen } from './Settings'

declare const __DEMO__: boolean
declare const __APP_VERSION__: string
const APP_VERSION = __APP_VERSION__

export function SystemScreen() {
  const snap = useSnapshot()
  const nav = useNav()
  const confirm = useConfirm()
  const msgs = messageCount(snap)
  const inbox = snap.devices.filter((d) => !d.r).length
  const devCount = snap.devices.filter((d) => d.r).length

  return (
    <Screen title="System">
      <button className={'banner glass'} onClick={() => nav.push(<MessagesScreen />)}>
        <span className="row-icon" style={{ background: msgs ? 'var(--red)' : 'var(--green)' }}><Icon name={msgs ? 'warn' : 'check'} /></span>
        <span style={{ flex: 1 }}>
          <div className="t-headline">{msgs ? `${msgs} ${msgs === 1 ? 'Meldung' : 'Meldungen'}` : 'Keine Meldungen'}</div>
          <div className="t-foot c2">Service- und Alarmmeldungen</div>
        </span>
        <Icon name="right" size={16} style={{ color: 'var(--label3)' }} />
      </button>
      <Section>
        <List>
          <Row icon="cube" iconBg="var(--blue)" title="Geräte" detail={devCount} chevron onClick={() => nav.push(<DevicesScreen />)} />
          <Row icon="antenna" iconBg="var(--green)" title="Geräte anlernen" detail={inbox ? `${inbox} neu` : undefined} chevron onClick={() => nav.push(<PairingScreen />)} />
          <Row icon="grid" iconBg="var(--indigo)" title="Räume & Gewerke" chevron onClick={() => nav.push(<GroupsScreen />)} />
          <Row icon="link" iconBg="var(--purple)" title="Direktverknüpfungen" chevron onClick={() => nav.push(<LinksScreen />)} />
          <Row icon="sliders" iconBg="var(--label2)" title="Systemsteuerung" subtitle="Sicherheit, Firewall, Firmware, Backup, Neustart" chevron onClick={() => nav.push(<SettingsScreen />)} />
        </List>
      </Section>
      <Section>
        <List>
          <Row icon="brush" iconBg="var(--pink)" title="Darstellung" chevron onClick={() => nav.push(<AppearanceScreen />)} />
          <Row icon="info" iconBg="var(--label2)" title="Zentrale" chevron onClick={() => nav.push(<InfoScreen />)} />
          <Row icon="refresh" iconBg="var(--teal)" title="Daten neu laden" onClick={() => ccu.reload().then(() => toast('Aktualisiert')).catch(toastError)} />
          <Row icon="wrench" iconBg="var(--label2)" title="Diagnose" chevron onClick={() => nav.push(<DiagnoseScreen />)} />
        </List>
      </Section>
      <Section>
        <List>
          <Row icon="link" iconBg="var(--label2)" title="Klassische Oberfläche" subtitle="Original-WebUI der CCU3" chevron onClick={() => window.open('/', '_blank')} />
        </List>
      </Section>
      <Section>
        <List>
          <Row title="Abmelden" destructive onClick={async () => { if (await confirm({ title: 'Abmelden?', confirm: 'Abmelden', destructive: true })) ccu.logout() }} />
        </List>
      </Section>
    </Screen>
  )
}

function InfoScreen() {
  const [info, setInfo] = useState<{ version: string; serial: string; ifaces: { name: string; port: number; info: string }[] } | null>(null)
  useEffect(() => { ccu.systemInfo().then(setInfo).catch(toastError) }, [])
  return (
    <Screen title="Zentrale">
      <Section>
        <List>
          <Row title="Firmware" detail={info?.version || '…'} />
          <Row title="Seriennummer" detail={info?.serial || '…'} />
          <Row title="Angemeldet als" detail={ccu.username} />
          <Row title="CCU Glassdesign" detail={`${APP_VERSION}${__DEMO__ ? ' (Demo)' : ''}`} />
        </List>
      </Section>
      {info && info.ifaces.length > 0 && (
        <Section title="Schnittstellen">
          <List>{info.ifaces.map((i) => <Row key={i.name} title={IFACE_LABEL[i.name] ?? i.name} subtitle={i.name} detail={i.port ? `Port ${i.port}` : undefined} />)}</List>
        </Section>
      )}
    </Screen>
  )
}
