import { session } from './api/storage'
import { useEffect, useState, useSyncExternalStore } from 'react'
import { motion } from 'motion/react'
import { ccu } from './api/ccu'
import { messageCount, useSnapshot } from './model/store'
import { NavStack } from './ui/nav'
import { SheetHost } from './ui/sheet'
import { ToastHost } from './ui/toast'
import { Icon } from './ui/icons'
import { Spinner } from './ui/kit'
import { springDefault, haptic } from './ui/physics'
import { LoginScreen } from './screens/Login'
import { HomeScreen } from './screens/Home'
import { FuncsScreen } from './screens/Funcs'
import { AutomationScreen } from './screens/Automation'
import { SystemScreen } from './screens/System'
import { applyAppearance } from './screens/Appearance'
import { LoadErrorScreen } from './screens/Diagnose'

const TABS = [
  { id: 'home', label: 'Zuhause', icon: 'home' },
  { id: 'funcs', label: 'Gewerke', icon: 'layers' },
  { id: 'auto', label: 'Automation', icon: 'automation' },
  { id: 'system', label: 'System', icon: 'gear' },
] as const
type TabId = (typeof TABS)[number]['id']

export default function App() {
  const auth = useSyncExternalStore(ccu.subscribe, () => ccu.auth)
  const connected = useSyncExternalStore(ccu.subscribe, () => ccu.connected)
  const loadError = useSyncExternalStore(ccu.subscribe, () => ccu.loadError)
  const snap = useSnapshot()
  const [tab, setTab] = useState<TabId>(() => (session.getItem('glassdesign.tab') as TabId) || 'home')

  useEffect(() => { applyAppearance(); ccu.boot() }, [])
  useEffect(() => { session.setItem('glassdesign.tab', tab) }, [tab])

  const msgCount = messageCount(snap)

  let body
  if (auth === 'loggedIn' && !snap.loaded && loadError) {
    body = <LoadErrorScreen />
  } else if (auth === 'unknown' || (auth === 'loggedIn' && !snap.loaded)) {
    body = (
      <div style={{ height: '100%', display: 'grid', placeItems: 'center', textAlign: 'center' }}>
        <div><Spinner style={{ width: 30, height: 30, margin: '0 auto 14px' }} /><div className="t-sub c2">{auth === 'loggedIn' ? 'Lade Geräte von der Zentrale …' : ''}</div></div>
      </div>
    )
  } else if (auth === 'loggedOut') {
    body = <LoginScreen />
  } else {
    body = (
      <>
        {TABS.map((t) => (
          <div key={t.id} style={{ position: 'absolute', inset: 0, visibility: tab === t.id ? 'visible' : 'hidden' }} aria-hidden={tab !== t.id}>
            <NavStack active={tab === t.id} root={
              t.id === 'home' ? <HomeScreen /> : t.id === 'funcs' ? <FuncsScreen /> : t.id === 'auto' ? <AutomationScreen /> : <SystemScreen />
            } />
          </div>
        ))}
        <TabBar tab={tab} onTab={(t) => {
          if (t === tab) window.dispatchEvent(new CustomEvent('glassdesign:tabreselect', { detail: 'root' }))
          setTab(t); haptic()
        }} badge={msgCount} />
        {!connected && (
          <div className="toast-wrap"><div className="toast glass"><span className="offline-dot" /> Keine Verbindung zur Zentrale – neuer Versuch läuft …</div></div>
        )}
      </>
    )
  }

  return (
    <SheetHost>
      <div className="wallpaper" />
      <div className="app">{body}</div>
      <ToastHost />
    </SheetHost>
  )
}

function TabBar({ tab, onTab, badge }: { tab: TabId; onTab: (t: TabId) => void; badge: number }) {
  const idx = TABS.findIndex((t) => t.id === tab)
  return (
    <nav className="tabbar-wrap">
      <div className="tabbar glass" role="tablist">
        <motion.div className="tab-lens" initial={false} animate={{ left: `calc(${(idx * 100) / TABS.length}% + 4px)`, width: `calc(${100 / TABS.length}% - 8px)` }} transition={springDefault} />
        {TABS.map((t) => (
          <button key={t.id} role="tab" aria-selected={tab === t.id} className={'tab' + (tab === t.id ? ' active' : '')} onClick={() => onTab(t.id)}>
            <Icon name={t.icon} />
            {t.label}
            {t.id === 'system' && badge > 0 && <span className="badge">{badge}</span>}
          </button>
        ))}
      </div>
    </nav>
  )
}
