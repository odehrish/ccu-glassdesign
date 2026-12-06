import { activeAlarms, useSnapshot, useVersion } from '../model/store'
import { NON_ACK_SERVICES, serviceKey, serviceText, tr } from '../model/i18n'
import { fmtRelative } from '../model/kinds'
import { ccu } from '../api/ccu'
import { Empty, List, Row, Screen, Section } from '../ui/kit'
import { useNav } from '../ui/nav'
import { toast, toastError } from '../ui/toast'
import { DeviceScreen } from './Devices'

const ICON: Record<string, [string, string]> = {
  UNREACH: ['signalSlash', 'var(--red)'], STICKY_UNREACH: ['signalSlash', 'var(--orange)'], LOW_BAT: ['battery', 'var(--orange)'], LOWBAT: ['battery', 'var(--orange)'],
  CONFIG_PENDING: ['refresh', 'var(--blue)'], UPDATE_PENDING: ['sparkle', 'var(--indigo)'], SABOTAGE: ['warn', 'var(--red)'], DUTY_CYCLE: ['wave', 'var(--orange)'],
}

export function MessagesScreen() {
  const snap = useSnapshot()
  useVersion()
  const nav = useNav()
  const alarms = activeAlarms(snap)
  const svc = snap.services.map((s) => {
    const dp = snap.dps.get(s.tr)
    return { s, ch: dp?.ch, key: serviceKey(s.n) }
  })
  const ackable = svc.filter((x) => !NON_ACK_SERVICES.has(x.key)).map((x) => x.s.id)

  return (
    <Screen title="Meldungen" right={ackable.length ? (
      <button className="pill-btn glass" onClick={() => ccu.ackServices(ackable).then(() => toast('Bestätigt')).catch(toastError)}>Alle bestätigen</button>
    ) : undefined}>
      {alarms.length > 0 && (
        <Section title="Alarme">
          <List>
            {alarms.map((a) => (
              <Row key={a.id} icon="bell" iconBg="var(--red)" title={tr(a.n)} subtitle={`${tr(a.n1) || 'ausgelöst'} · ${fmtRelative(a.ts)}`}
                right={<button className="pill" onClick={() => ccu.ackAlarm(a.id).then(() => toast('Alarm bestätigt')).catch(toastError)}>Bestätigen</button>} />
            ))}
          </List>
        </Section>
      )}
      {svc.length > 0 && (
        <Section title="Servicemeldungen" footer="„Kommunikation gestört“, „Batterie schwach“ und „Konfiguration ausstehend“ verschwinden von selbst, sobald die Ursache behoben ist.">
          <List>
            {svc.sort((a, b) => b.s.ts - a.s.ts).map(({ s, ch, key }) => {
              const [icon, color] = ICON[key] ?? ['warn', 'var(--orange)']
              return (
                <Row key={s.id} icon={icon} iconBg={color} title={ch ? ch.device.n : s.n} subtitle={`${serviceText(s.n)} · seit ${fmtRelative(s.ts)}`}
                  onClick={ch ? () => nav.push(<DeviceScreen devId={ch.device.id} />) : undefined}
                  right={!NON_ACK_SERVICES.has(key) ? <button className="pill" onClick={(e) => { e.stopPropagation(); ccu.ackServices([s.id]).then(() => toast('Bestätigt')).catch(toastError) }}>Bestätigen</button> : undefined}
                  chevron={!!ch && NON_ACK_SERVICES.has(key)} />
              )
            })}
          </List>
        </Section>
      )}
      {!alarms.length && !svc.length && <Empty icon="check" title="Alles in Ordnung" text="Keine Service- oder Alarmmeldungen." />}
    </Screen>
  )
}
