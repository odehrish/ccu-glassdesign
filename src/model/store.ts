import { useSyncExternalStore } from 'react'
import type { Channel, Device, RawGroup, RawProgram, RawService, RawSysvar, Scalar, Structure, ValuesUpdate, RawDatapoint } from './types'

interface Val { v: Scalar; ts: number }

export interface Snapshot {
  loaded: boolean
  devices: Device[]
  channels: Map<number, Channel>
  dps: Map<number, { dp: RawDatapoint; ch: Channel }>
  rooms: RawGroup[]
  funcs: RawGroup[]
  programs: RawProgram[]
  sysvars: RawSysvar[]
  services: RawService[]
  serverOffset: number
}

const empty: Snapshot = {
  loaded: false, devices: [], channels: new Map(), dps: new Map(), rooms: [], funcs: [], programs: [], sysvars: [], services: [], serverOffset: 0,
}

type Listener = () => void

class Store {
  snap: Snapshot = empty
  vals = new Map<number, Val>()
  sv = new Map<number, Val & { al?: number }>()
  pending = new Map<number, number>()
  version = 0
  private listeners = new Set<Listener>()

  subscribe = (l: Listener) => {
    this.listeners.add(l)
    return () => this.listeners.delete(l)
  }

  private emit() {
    this.version++
    for (const l of this.listeners) l()
  }

  setStructure(s: Structure) {
    const channels = new Map<number, Channel>()
    const dps = new Map<number, { dp: RawDatapoint; ch: Channel }>()
    const roomOf = new Map<number, number[]>()
    const funcOf = new Map<number, number[]>()
    for (const r of s.rooms) for (const c of r.c) roomOf.set(c, [...(roomOf.get(c) ?? []), r.id])
    for (const f of s.funcs) for (const c of f.c) funcOf.set(c, [...(funcOf.get(c) ?? []), f.id])
    this.vals.clear()
    const devices: Device[] = s.devices.map((d) => {
      const dev: Device = { id: d.id, n: d.n, a: d.a, t: d.t, if: d.if, r: d.r, channels: [] }
      dev.channels = d.ch.map((c) => {
        const ch: Channel = { ...c, device: dev, dps: {}, rooms: roomOf.get(c.id) ?? [], funcs: funcOf.get(c.id) ?? [] }
        for (const dp of c.dp) {
          ch.dps[dp.k] = dp
          dps.set(dp.id, { dp, ch })
          this.vals.set(dp.id, { v: dp.v, ts: dp.ts })
        }
        channels.set(c.id, ch)
        return ch
      })
      return dev
    })
    this.sv.clear()
    for (const v of s.sysvars) this.sv.set(v.id, { v: v.v, ts: v.ts, al: v.al })
    this.snap = {
      loaded: true, devices, channels, dps, rooms: s.rooms, funcs: s.funcs, programs: s.programs, sysvars: s.sysvars,
      services: s.services, serverOffset: s.now - Math.floor(Date.now() / 1000),
    }
    this.emit()
  }

  applyValues(u: ValuesUpdate) {
    const nowMs = Date.now()
    for (const [id, v, ts] of u.dp) {
      const until = this.pending.get(id)
      if (until && until > nowMs) {
        const cur = this.vals.get(id)
        if (cur && cur.v !== v) continue
        this.pending.delete(id)
      }
      this.vals.set(id, { v, ts })
    }
    for (const row of u.sv) this.sv.set(row[0], { v: row[1], ts: row[2], al: row[3] })
    let programs = this.snap.programs
    if (u.prg.length) {
      const byId = new Map(u.prg.map((p) => [p[0], p]))
      programs = programs.map((p) => {
        const r = byId.get(p.id)
        return r && (r[1] !== p.a || r[2] !== p.lt) ? { ...p, a: r[1], lt: r[2] } : p
      })
    }
    const servicesChanged = JSON.stringify(u.svc.map((s) => s.id)) !== JSON.stringify(this.snap.services.map((s) => s.id))
    this.snap = { ...this.snap, programs, services: servicesChanged ? u.svc : this.snap.services, serverOffset: u.now - Math.floor(nowMs / 1000) }
    this.emit()
  }

  setLocal(dpId: number, v: Scalar, holdMs = 6000) {
    this.vals.set(dpId, { v, ts: Math.floor(Date.now() / 1000) + this.snap.serverOffset })
    this.pending.set(dpId, Date.now() + holdMs)
    this.emit()
  }

  setLocalSysvar(id: number, v: Scalar) {
    const cur = this.sv.get(id)
    this.sv.set(id, { ...(cur ?? { ts: 0 }), v })
    this.emit()
  }

  patch(fn: (s: Snapshot) => Snapshot) {
    this.snap = fn(this.snap)
    this.emit()
  }

  reset() {
    this.snap = empty
    this.vals.clear()
    this.sv.clear()
    this.emit()
  }
}

export const store = new Store()

export function useSnapshot(): Snapshot {
  return useSyncExternalStore(store.subscribe, () => store.snap)
}

export function useVersion(): number {
  return useSyncExternalStore(store.subscribe, () => store.version)
}

export function useDpValue(dp: RawDatapoint | undefined): Scalar | undefined {
  return useSyncExternalStore(store.subscribe, () => (dp ? store.vals.get(dp.id)?.v : undefined))
}

export function useDpTs(dp: RawDatapoint | undefined): number {
  return useSyncExternalStore(store.subscribe, () => (dp ? store.vals.get(dp.id)?.ts ?? 0 : 0))
}

export function useSysvarValue(id: number): Scalar | undefined {
  return useSyncExternalStore(store.subscribe, () => store.sv.get(id)?.v)
}

export const getVal = (dp: RawDatapoint | undefined): Scalar | undefined => (dp ? store.vals.get(dp.id)?.v : undefined)

export function activeAlarms(snap: Snapshot) {
  return snap.sysvars.filter((s) => {
    if (s.s !== 6) return false
    const cur = store.sv.get(s.id)
    return (cur?.al ?? s.al) === 1 && (cur?.v ?? s.v) === true
  })
}
export const messageCount = (snap: Snapshot) => snap.services.length + activeAlarms(snap).length
