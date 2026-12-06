import { useState } from 'react'
import { motion } from 'motion/react'
import { ccu } from '../api/ccu'
import { RpcError } from '../api/rpc'
import { Icon } from '../ui/icons'
import { Spinner, Switch } from '../ui/kit'

export function LoginScreen() {
  const [user, setUser] = useState(ccu.username)
  const [pass, setPass] = useState('')
  const [remember, setRemember] = useState(true)
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<string | null>(ccu.error)

  const submit = async (e: React.FormEvent) => {
    e.preventDefault()
    setBusy(true)
    setErr(null)
    try {
      await ccu.login(user.trim(), pass, remember)
    } catch (e) {
      setErr(e instanceof RpcError && e.code === 501 ? 'Benutzername oder Passwort falsch – oder zu viele offene Sitzungen.' : e instanceof Error ? e.message : String(e))
    } finally {
      setBusy(false)
    }
  }

  return (
    <div style={{ height: '100%', overflowY: 'auto', display: 'grid', placeItems: 'center', padding: 'calc(var(--safe-top) + 20px) 20px calc(var(--safe-bottom) + 20px)' }}>
      <motion.form onSubmit={submit} initial={{ opacity: 0, y: 20, scale: 0.98 }} animate={{ opacity: 1, y: 0, scale: 1 }} transition={{ type: 'spring', bounce: 0, duration: 0.5 }}
        style={{ width: 'min(400px, 100%)' }}>
        <div style={{ textAlign: 'center', marginBottom: 26 }}>
          <div className="glass" style={{ width: 84, height: 84, borderRadius: 24, margin: '0 auto 16px', display: 'grid', placeItems: 'center', background: 'linear-gradient(145deg, #4f8cff, #2b5fd9)', color: '#fff' }}>
            <Icon name="home" size={46} />
          </div>
          <h1 className="t-large" style={{ margin: 0 }}>CCU Glassdesign</h1>
          <div className="t-sub c2" style={{ marginTop: 4 }}>Anmelden an deiner CCU3</div>
        </div>
        <div className="list glass-thin">
          <label className="row"><span style={{ width: 110 }}>Benutzer</span>
            <input className="field" value={user} onChange={(e) => setUser(e.target.value)} autoComplete="username" autoCapitalize="none" autoCorrect="off" />
          </label>
          <label className="row"><span style={{ width: 110 }}>Passwort</span>
            <input className="field" type="password" value={pass} onChange={(e) => setPass(e.target.value)} autoComplete="current-password" placeholder="leer, falls keins gesetzt" />
          </label>
          <div className="row"><span className="grow">Angemeldet bleiben</span><Switch on={remember} onChange={setRemember} label="Angemeldet bleiben" /></div>
        </div>
        <div className="t-foot c2" style={{ padding: '8px 16px 0' }}>
          „Angemeldet bleiben“ speichert die Zugangsdaten in diesem Browser, damit die App sich nach einem Neustart der Zentrale selbst wieder anmeldet.
        </div>
        {err && <div className="t-sub" style={{ color: 'var(--red)', padding: '14px 16px 0', textAlign: 'center' }}>{err}</div>}
        <button className="pill-btn tint" type="submit" disabled={busy} style={{ width: '100%', justifyContent: 'center', height: 52, borderRadius: 26, marginTop: 22 }}>
          {busy ? <Spinner style={{ borderColor: 'rgba(255,255,255,0.3)', borderTopColor: '#fff' }} /> : 'Anmelden'}
        </button>
      </motion.form>
    </div>
  )
}
