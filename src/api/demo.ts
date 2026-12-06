import type { Transport } from './rpc'
import { RpcError } from './rpc'
import type { Structure, RawDatapoint, RawChannel, RawDevice, Scalar } from '../model/types'
import fixture from '../assets/demo_structure.json'
import demoPrograms from '../assets/demo_programs.json'
import type { PProgram } from './programs'

const now = () => Math.floor(Date.now() / 1000)

export class DemoTransport implements Transport {
  s: Structure = JSON.parse(JSON.stringify(fixture))
  byAddr = new Map<string, { ch: RawChannel; dev: RawDevice }>()
  installUntil = 0
  master = new Map<string, Record<string, string>>()
  progs: Record<string, PProgram> = JSON.parse(JSON.stringify(demoPrograms))
  links = [{ name: 'Taster Esstisch', description: '', flags: 0, sender: '00AAAA2B3C4D01:1', receiver: '00333A2B3C4D01:4' }]
  linkParams = new Map<string, Record<string, string>>()
  sec = { ssh: false, auth: true, https: false, led: { serviceLedOn: true, alarmLedOn: true }, fw: { services: [{ id: 'XMLRPC', access: 'restricted', ports: [2001, 2010] }, { id: 'REGA', access: 'restricted', ports: [8181] }], ips: ['192.168.178.0/24'], userports: [] as number[], mode: 'RESTRICTIVE' } }
  fwDone = new Set<string>()

  constructor() {
    const t = now()
    for (const d of this.s.devices) for (const c of d.ch) {
      this.byAddr.set(c.a, { ch: c, dev: d })
      for (const p of c.dp) if (p.ts) p.ts = t - Math.floor(Math.random() * 7200)
    }
    for (const sv of this.s.sysvars) if (sv.ts) sv.ts = t - 3600
    for (const p of this.s.programs) p.lt = t - Math.floor(Math.random() * 86400)
    for (const x of this.s.services) { x.ts = t - 5400; x.lt = t - 600 }

    setInterval(() => this.drift(), 8000)
  }

  private dp(addr: string, key: string): RawDatapoint | undefined {
    return this.byAddr.get(addr)?.ch.dp.find((p) => p.k === key)
  }
  private set(addr: string, key: string, v: Scalar) {
    const p = this.dp(addr, key)
    if (p) { p.v = v; p.ts = now() }
  }

  private drift() {
    for (const d of this.s.devices) for (const c of d.ch) for (const p of c.dp) {
      if (p.k === 'ACTUAL_TEMPERATURE' && typeof p.v === 'number' && Math.random() < 0.3) { p.v = Math.round((p.v + (Math.random() - 0.5) * 0.2) * 10) / 10; p.ts = now() }
      if (p.k === 'POWER' && typeof p.v === 'number') { const on = this.dp(c.a.replace(/:\d+$/, ':3'), 'STATE')?.v === true; p.v = on ? Math.round((38 + Math.random() * 10) * 10) / 10 : 0; p.ts = now() }
    }
  }

  async call(method: string, params: Record<string, unknown>): Promise<unknown> {
    await new Promise((r) => setTimeout(r, 60 + Math.random() * 90))
    switch (method) {
      case 'Session.login': return 'demo'
      case 'Session.renew': case 'Session.logout': return true
      case 'ReGa.runScript': return this.script(String(params.script))
      case 'Interface.setValue': return this.setValue(String(params.address), String(params.valueKey), params.value as Scalar)
      case 'Program.execute': { const p = this.s.programs.find((x) => x.id === Number(params.id)); if (p) p.lt = now(); return true }
      case 'CCU.getVersion': return '3.89.11'
      case 'CCU.getSerial': return 'DEMO000000'
      case 'Interface.listInterfaces': return [{ name: 'BidCos-RF', port: 2001, info: 'BidCos-RF' }, { name: 'HmIP-RF', port: 2010, info: 'HmIP-RF' }, { name: 'VirtualDevices', port: 9292, info: 'Virtual Devices' }]
      case 'Interface.setInstallModeHMIP': this.installUntil = params.on === 'true' ? Date.now() + Number(params.time) * 1000 : 0; return true
      case 'Interface.getInstallMode': return Math.max(0, Math.round((this.installUntil - Date.now()) / 1000))
      case 'Interface.getParamsetDescription': return params.paramsetKey && params.paramsetKey !== 'MASTER' ? this.linkDesc() : this.paramDesc(String(params.address))
      case 'Interface.getParamset': {
        const key = `${params.address}|${params.paramsetKey ?? 'MASTER'}`
        const desc = params.paramsetKey && params.paramsetKey !== 'MASTER' ? this.linkDesc() : this.paramDesc(String(params.address))
        return { ...Object.fromEntries(desc.map((p) => [p.NAME, p.DEFAULT])), ...(this.master.get(key) ?? {}) }
      }
      case 'Interface.putParamset': {
        const key = `${params.address}|${params.paramsetKey ?? 'MASTER'}`
        const cur = this.master.get(key) ?? {}
        for (const x of params.set as { name: string; value: string }[]) cur[x.name] = x.value
        this.master.set(key, cur)
        return true
      }
      case 'Interface.getLinks': return params.interface === 'HmIP-RF' ? this.links : []
      case 'Interface.addLink': this.links.push({ name: String(params.name), description: '', flags: 0, sender: String(params.sender), receiver: String(params.receiver) }); return true
      case 'Interface.removeLink': this.links = this.links.filter((l) => !(l.sender === params.sender && l.receiver === params.receiver)); return true
      case 'Interface.setLinkInfo': { const l = this.links.find((x) => x.sender === params.sender && x.receiver === params.receiver); if (l) { l.name = String(params.name); l.description = String(params.description) } return true }
      case 'Interface.listDevices': return this.listDevices(String(params.interface))
      case 'Interface.updateFirmware': this.fwDone.add(String(params.device)); return true
      case 'Interface.refreshDeployedDeviceFirmwareList': return true
      case 'CCU.getSSHState': return this.sec.ssh
      case 'CCU.getAuthEnabled': return this.sec.auth
      case 'CCU.getHttpsRedirectEnabled': return this.sec.https
      case 'CCU.getInfoLedConfig': return this.sec.led
      case 'Firewall.getConfiguration': return this.sec.fw
      case 'CCU.setSSH': this.sec.ssh = params.mode === 'true'; return true
      case 'CCU.setAuthEnabled': this.sec.auth = params.enabled === 'true'; return true
      case 'CCU.setHttpsRedirectEnabled': this.sec.https = params.enabled === 'true'; return true
      case 'CCU.setInfoLedConfig': this.sec.led = { serviceLedOn: params.serviceLedOn === 'true', alarmLedOn: params.alarmLedOn === 'true' }; return true
      case 'Firewall.setConfiguration': {
        const c = params as unknown as { services: { name: string; access: string }[]; ips: string[]; mode: string }
        this.sec.fw = { ...this.sec.fw, services: this.sec.fw.services.map((x) => ({ ...x, access: c.services.find((y) => y.name === x.id)?.access ?? x.access })), ips: c.ips, mode: c.mode }
        return true
      }
      case 'CCU.restartReGa': return true
      case 'Interface.deleteDevice': this.s.devices = this.s.devices.filter((d) => d.a !== params.address); return true
      default: throw new RpcError(401, `Im Demo-Modus nicht verfügbar (${method})`)
    }
  }

  private linkDesc() {
    const P = (NAME: string, TYPE: string, MIN: string, MAX: string, DEFAULT: string, UNIT = '', VALUE_LIST?: string) => ({ NAME, TYPE, MIN, MAX, DEFAULT, UNIT, OPERATIONS: '3', FLAGS: '1', VALUE_LIST })
    return [P('SHORT_ACTION_TYPE', 'ENUM', '0', '3', '1', '', 'NO_ACTION TOGGLE ON OFF'), P('LONG_ACTION_TYPE', 'ENUM', '0', '5', '4', '', 'NO_ACTION TOGGLE ON OFF UPDIM DOWNDIM'),
      P('SHORT_ON_LEVEL', 'FLOAT', '0', '1', '1', '100%'), P('SHORT_ON_TIME', 'FLOAT', '0', '111600', '111600', 's'), P('SHORT_OFF_TIME', 'FLOAT', '0', '111600', '111600', 's'), P('SHORT_RAMP_ON_TIME', 'FLOAT', '0', '111600', '0.5', 's')]
  }

  private listDevices(iface: string) {
    const src: Record<string, string[]> = { KEY_TRANSCEIVER: ['SWITCH', 'DIMMER', 'SHUTTER', 'BLIND'], MOTION_DETECTOR_TRANSCEIVER: ['SWITCH', 'DIMMER'], SHUTTER_CONTACT: ['SWITCH', 'WINDOW'], ROTARY_HANDLE_TRANSCEIVER: ['SWITCH', 'WINDOW'] }
    const tgt: Record<string, string[]> = { SWITCH_VIRTUAL_RECEIVER: ['SWITCH'], SWITCH: ['SWITCH'], DIMMER_VIRTUAL_RECEIVER: ['DIMMER'], SHUTTER_VIRTUAL_RECEIVER: ['SHUTTER'], BLIND_VIRTUAL_RECEIVER: ['BLIND'], BLIND: ['SHUTTER'], HEATING_CLIMATECONTROL_TRANSCEIVER: ['WINDOW'] }
    const out: unknown[] = []
    for (const d of this.s.devices) {
      if (d.if !== iface) continue
      const upd = d.t === 'HmIP-BSM' && !this.fwDone.has(d.a)
      out.push({ type: d.t, address: d.a, children: d.ch.map((c) => c.a), firmware: upd ? '1.6.2' : '1.8.0', availableFirmware: upd ? '1.8.0' : '1.8.0', updatable: '1', firmwareUpdateState: this.fwDone.has(d.a) ? 'DELIVER_FIRMWARE_IMAGE' : upd ? 'READY_FOR_UPDATE' : 'UP_TO_DATE' })
      for (const c of d.ch) out.push({ type: c.t, address: c.a, parent: d.a, linkSourceRoles: src[c.t] ?? [], linkTargetRoles: tgt[c.t] ?? [] })
    }
    return out
  }

  private paramDesc(addr: string) {
    const type = this.byAddr.get(addr)?.ch.t ?? ''
    const P = (NAME: string, TYPE: string, MIN: string, MAX: string, DEFAULT: string, UNIT = '', VALUE_LIST?: string) => ({ NAME, TYPE, MIN, MAX, DEFAULT, UNIT, OPERATIONS: '3', FLAGS: '1', VALUE_LIST })
    if (/CLIMATE/.test(type)) return [P('TEMPERATURE_OFFSET', 'FLOAT', '-3.5', '3.5', '0.0', '°C'), P('BOOST_TIME_PERIOD', 'INTEGER', '0', '15', '5', 'min'), P('CHILDREN_LOCK', 'BOOL', '0', '1', '0'), P('DISPLAY_MODE', 'ENUM', '0', '1', '0', '', 'ACTUAL_VALUE SET_POINT')]
    if (/SHUTTER|BLIND/.test(type)) return [P('REFERENCE_RUNNING_TIME_BOTTOM_TOP', 'FLOAT', '0', '6000', '50', 's'), P('REFERENCE_RUNNING_TIME_TOP_BOTTOM', 'FLOAT', '0', '6000', '48', 's'), P('ENDPOSITION_AUTO_DETECT', 'BOOL', '0', '1', '1')]
    if (/:0$/.test(addr)) return [P('ROUTER_MODULE_ENABLED', 'BOOL', '0', '1', '0'), P('LOCAL_RESET_DISABLED', 'BOOL', '0', '1', '0')]
    return []
  }

  private setValue(addr: string, key: string, value: Scalar) {
    const e = this.byAddr.get(addr)
    if (!e) throw new RpcError(501, 'Unbekannte Adresse')
    const dev = e.dev.a
    const idx = Number(addr.split(':')[1])
    const mirror = (k: string, v: Scalar) => {
      for (let i = idx - 1; i > 0; i--) { const a = `${dev}:${i}`; if (this.byAddr.get(a)?.ch.t.endsWith('_TRANSMITTER') && this.dp(a, k)) { this.set(a, k, v); break } }
    }
    switch (key) {
      case 'STATE': case 'LEVEL': case 'LEVEL_2':
        this.set(addr, key, value); mirror(key, value); break
      case 'LOCK_TARGET_LEVEL': this.set(addr, 'LOCK_STATE', Number(value) === 0 ? 1 : 2); break
      case 'CONTROL_MODE': this.set(addr, 'SET_POINT_MODE', Number(value)); break
      case 'MANU_MODE': this.set(addr, 'SET_TEMPERATURE', value); this.set(addr, 'CONTROL_MODE', 1); break
      case 'AUTO_MODE': this.set(addr, 'CONTROL_MODE', 0); break
      case 'STOP': case 'PRESS_SHORT': case 'PRESS_LONG': case 'OPEN': break
      default: this.set(addr, key, value)
    }
    return true
  }

  private script(src: string): string {
    if (src.includes('! glassdesign:structure')) return JSON.stringify({ ...this.s, now: now() })
    if (src.includes('! glassdesign:values')) {
      const since = Number(/integer iSince = (-?\d+)/.exec(src)?.[1] ?? 0)
      const dp: [number, Scalar, number][] = []
      for (const d of this.s.devices) for (const c of d.ch) for (const p of c.dp) if (p.ts >= since) dp.push([p.id, p.v, p.ts])
      return JSON.stringify({
        now: now(), dp,
        sv: this.s.sysvars.filter((x) => x.ts >= since).map((x) => (x.s === 6 ? [x.id, x.v, x.ts, x.al ?? 0] : [x.id, x.v, x.ts])),
        prg: this.s.programs.map((p) => [p.id, p.a, p.lt]),
        svc: this.s.services,
      })
    }
    if (src.includes('! glassdesign:program')) {
      const id = String(/integer iPrg = (\d+)/.exec(src)?.[1])
      const p = this.progs[id] ?? (() => { const x = this.s.programs.find((y) => String(y.id) === id); return x ? { id: x.id, n: x.n, i: x.i, a: x.a, vis: x.vis, rules: [{ id: 0, elseif: true, groups: [], dest: { brk: false, a: [] } }] } : null })()
      if (!p) throw new RpcError(-5, 'Programm nicht gefunden')
      return JSON.stringify(p)
    }
    const m = /^! @op (.*)$/m.exec(src)
    if (!m) return ''
    const op = JSON.parse(m[1])
    const ch = (id: number) => { for (const d of this.s.devices) for (const c of d.ch) if (c.id === id) return c; return undefined }
    const sv = (id: number) => this.s.sysvars.find((x) => x.id === id)
    switch (op.op) {
      case 'rename': {
        const d = this.s.devices.find((x) => x.id === op.id); if (d) d.n = op.name
        const c = ch(op.id); if (c) c.n = op.name
        for (const g of [...this.s.rooms, ...this.s.funcs]) if (g.id === op.id) g.n = op.name
        break
      }
      case 'setSysvar': { const x = sv(op.id); if (x) { x.v = op.v; x.ts = now() } break }
      case 'programActive': { const p = this.s.programs.find((x) => x.id === op.id); if (p) p.a = op.active; break }
      case 'programDelete': this.s.programs = this.s.programs.filter((x) => x.id !== op.id); break
      case 'serviceAck': this.s.services = this.s.services.filter((x) => !op.ids.includes(x.id)); break
      case 'alarmAck': { const x = sv(op.id); if (x) { x.al = 0; x.ts = now() } break }
      case 'favorite': { const c = ch(op.id); if (c) { if (op.order === null) delete c.fav; else c.fav = String(op.order) } break }
      case 'deviceReady': { const d = this.s.devices.find((x) => x.id === op.id); if (d) d.r = true; break }
      case 'groupMember': {
        const g = [...this.s.rooms, ...this.s.funcs].find((x) => x.id === op.group)
        if (g) g.c = op.add ? [...new Set([...g.c, op.id])] : g.c.filter((x) => x !== op.id)
        break
      }
      case 'channelVisible': { const c = ch(op.id); if (c) c.vis = op.visible; break }
      case 'createGroup': { const id = Math.floor(Math.random() * 1e6) + 50000; (op.kind === 'room' ? this.s.rooms : this.s.funcs).push({ id, n: op.name, i: '', c: [] }); return String(id) }
      case 'deleteGroup': if (op.kind === 'room') this.s.rooms = this.s.rooms.filter((x) => x.id !== op.id); else this.s.funcs = this.s.funcs.filter((x) => x.id !== op.id); break
      case 'createSysvar': {
        const id = Math.floor(Math.random() * 1e6) + 60000
        const k = op.kind as string
        this.s.sysvars.push({
          id, n: op.name, t: k === 'bool' ? 2 : k === 'number' ? 4 : k === 'enum' ? 16 : 20, s: k === 'bool' ? 2 : k === 'enum' ? 29 : k === 'string' ? 11 : 0,
          i: '', u: op.opts.unit ?? '', mi: op.opts.min, ma: op.opts.max, l: op.opts.list, n0: op.opts.n0, n1: op.opts.n1,
          v: k === 'bool' ? false : k === 'string' ? '' : 0, ts: now(), vis: true, in: false, ch: 65535,
        })
        return String(id)
      }
      case 'programSave': {
        const p = op.program as PProgram
        const id = p.id || Math.floor(Math.random() * 1e6) + 70000
        let tmId = 5000
        for (const r of p.rules) for (const g of r.groups) for (const c of g.s) if (c.tm) c.tm.id = ++tmId
        this.progs[id] = { ...p, id }
        const ex = this.s.programs.find((x) => x.id === id)
        if (ex) Object.assign(ex, { n: p.n, i: p.i, a: p.a, vis: p.vis })
        else this.s.programs.push({ id, n: p.n, i: p.i, a: p.a, vis: p.vis, in: false, lt: 0 })
        return `ok ${id}`
      }
      case 'deleteSysvar': this.s.sysvars = this.s.sysvars.filter((x) => x.id !== op.id); break
    }
    return 'ok'
  }
}
