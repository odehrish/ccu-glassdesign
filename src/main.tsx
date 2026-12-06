import { local } from './api/storage'
import { createRoot } from 'react-dom/client'
import './ui/theme.css'
import App from './App'
import { ccu } from './api/ccu'

declare const __DEMO__: boolean

async function start() {

  if (__DEMO__ || new URLSearchParams(location.search).has('demo')) {
    const { DemoTransport } = await import('./api/demo')
    ccu.setTransport(new DemoTransport())
    local.setItem('glassdesign.sid', 'demo')
    ccu.sid = 'demo'
  }
  createRoot(document.getElementById('root')!).render(<App />)
}
start()
