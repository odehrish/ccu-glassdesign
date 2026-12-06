import { local } from '../api/storage'
import { useState } from 'react'
import { HSlider, List, Row, Screen, Section, Segmented } from '../ui/kit'

const LS = 'glassdesign.appearance'
interface Appearance { theme: 'auto' | 'light' | 'dark'; glass: number }

export function loadAppearance(): Appearance {
  try { return { theme: 'auto', glass: 0.5, ...JSON.parse(local.getItem(LS) ?? '{}') } } catch { return { theme: 'auto', glass: 0.5 } }
}

export function applyAppearance(a = loadAppearance()) {
  const root = document.documentElement
  if (a.theme === 'auto') root.removeAttribute('data-theme')
  else root.setAttribute('data-theme', a.theme)
  root.style.setProperty('--glass', String(a.glass))
  const dark = a.theme === 'dark' || (a.theme === 'auto' && matchMedia('(prefers-color-scheme: dark)').matches)
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', dark ? '#000000' : '#f2f2f7')
}

export function AppearanceScreen() {
  const [a, setA] = useState(loadAppearance)
  const update = (p: Partial<Appearance>) => {
    const n = { ...a, ...p }
    setA(n)
    local.setItem(LS, JSON.stringify(n))
    applyAppearance(n)
  }
  return (
    <Screen title="Darstellung">
      <Section title="Erscheinungsbild">
        <Segmented value={a.theme} onChange={(theme) => update({ theme })} options={[{ value: 'auto', label: 'Automatisch' }, { value: 'light', label: 'Hell' }, { value: 'dark', label: 'Dunkel' }]} />
      </Section>
      <Section title="Glas" footer="Links matter und besser lesbar, rechts klarer und durchsichtiger.">
        <List>
          <div className="row" style={{ display: 'block', padding: '14px 16px' }}>
            <HSlider value={a.glass} onCommit={(glass) => update({ glass })} format={(v) => (v < 0.2 ? 'Matt' : v > 0.8 ? 'Klar' : `${Math.round(v * 100)} %`)} />
            <div style={{ display: 'flex', justifyContent: 'space-between', marginTop: 8 }} className="t-foot c2"><span>Matt</span><span>Klar</span></div>
          </div>
        </List>
      </Section>
      <Section title="Vorschau">
        <div className="tiles">
          <div className="tile on" style={{ ['--accent' as string]: 'var(--yellow)' }}><span className="tile-icon" /><div className="tile-text"><div className="tile-name">Eingeschaltet</div><div className="tile-state c2">Ein</div></div></div>
          <div className="tile"><span className="tile-icon" /><div className="tile-text"><div className="tile-name">Ausgeschaltet</div><div className="tile-state c2">Aus</div></div></div>
        </div>
      </Section>
      <Section>
        <List><Row title="Textgröße" subtitle="Folgt der Einstellung „Textgröße“ deines iPhones (Bedienungshilfen)." /></List>
      </Section>
    </Screen>
  )
}
