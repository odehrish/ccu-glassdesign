import { useState } from 'react'
import type { Channel } from '../model/types'
import { useVersion } from '../model/store'
import { describe } from './describe'
import { displayName } from '../model/kinds'
import { Icon } from '../ui/icons'
import { haptic } from '../ui/physics'
import { useLongPress } from '../ui/kit'
import { toastError } from '../ui/toast'

export function Tile({ ch, onOpen, onMenu }: { ch: Channel; onOpen: (ch: Channel) => void; onMenu?: (ch: Channel) => void }) {
  useVersion()
  const v = describe(ch)
  const [pressed, setPressed] = useState(false)
  const lp = useLongPress(() => onMenu?.(ch))

  const toggle = async (e: React.MouseEvent) => {
    e.stopPropagation()
    if (lp.fired.current) return
    if (!v.toggle || v.unreach) return onOpen(ch)
    haptic()
    try { await v.toggle() } catch (err) { toastError(err) }
  }

  return (
    <div
      role="button" tabIndex={0}
      className={'tile' + (v.on ? ' on' : '') + (pressed ? ' pressed' : '') + (v.alert ? ' alert' : '')}
      style={{ ['--accent' as string]: v.accent, opacity: v.unreach ? 0.55 : 1 }}
      {...lp.handlers}
      onPointerDown={(e) => { setPressed(true); lp.handlers.onPointerDown(e) }}
      onPointerUp={() => { setPressed(false); lp.handlers.onPointerUp() }}
      onPointerLeave={() => { setPressed(false); lp.handlers.onPointerCancel() }}
      onPointerCancel={() => { setPressed(false); lp.handlers.onPointerCancel() }}
      onClick={() => { if (!lp.fired.current) onOpen(ch) }}
      onKeyDown={(e) => { if (e.key === 'Enter') onOpen(ch) }}
      aria-label={`${displayName(ch)}: ${v.state}`}
    >
      <button className="tile-icon" onClick={toggle} aria-label={v.toggle ? `${displayName(ch)} umschalten` : displayName(ch)} tabIndex={-1}>
        <Icon name={v.icon} />
      </button>
      <div className="tile-text">
        <div className="tile-name">{displayName(ch)}</div>
        <div className="tile-state c2">{v.state}</div>
      </div>
      {v.level !== undefined && v.level > 0 && v.level < 1 && v.kind !== 'thermostat' && <div className="tile-level" style={{ width: `${v.level * 100}%` }} />}
    </div>
  )
}
