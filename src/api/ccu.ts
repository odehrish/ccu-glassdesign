import { local } from './storage'
import { HttpTransport, RpcError, parseScriptJson, type Transport } from './rpc'
import { normalizeStructure, normalizeValues } from './normalize'
import { scripts } from './scripts'
import { store } from '../model/store'
import type { Channel, ParamDescription, RawDatapoint, Scalar, Structure, ValuesUpdate } from '../model/types'
import { readProgramScript, writeProgramScript, type PProgram } from './programs'
import { dpType } from '../model/kinds'

const LS_SID = 'glassdesign.sid'
const LS_CRED = 'glassdesign.cred'
const LS_USER = 'glassdesign.user'

type AuthState = 'unknown' | 'loggedOut' | 'loggedIn'
type Listener = () => void

class Ccu {
  transport: Transport = new HttpTransport('')
  sid: string | null = local.getItem(LS_SID)
  auth: AuthState = 'unknown'
  error: string | null = null
  loadError: { message: string; excerpt?: string } | null = null
  loading = false
  connected = true
  private listeners = new Set<Listener>()
  private pollTimer: number | null = null
  private since = 0
  private polling = false
  private renewTimer: number | null = null

  subscribe = (l: Listener) => {
    this.listeners.add(l)
    return () => this.listeners.delete(l)
  }
  private emit() {
    for (const l of this.listeners) l()
  }

  setTransport(t: Transport) {
    this.transport = t
  }

  get username() {
    return local.getItem(LS_USER) ?? 'Admin'
  }

  async login(username: string, password: string, remember: boolean) {
    const sid = (await this.transport.call('Session.login', { username, password })) as string
    this.sid = sid
    local.setItem(LS_SID, sid)
    local.setItem(LS_USER, username)
    if (remember) local.setItem(LS_CRED, btoa(unescape(encodeURIComponent(JSON.stringify([username, password])))))
    else local.removeItem(LS_CRED)
    this.auth = 'loggedIn'
    this.emit()
    await this.start()
  }

  private async relogin(): Promise<boolean> {
    const raw = local.getItem(LS_CRED)
    if (!raw) return false
    try {
      const [u, p] = JSON.parse(decodeURIComponent(escape(atob(raw))))
      const sid = (await this.transport.call('Session.login', { username: u, password: p })) as string
      this.sid = sid
      local.setItem(LS_SID, sid)
      return true
    } catch {
      return false
    }
  }

  async logout() {
    this.stopPolling()
    try {
      if (this.sid) await this.transport.call('Session.logout', { _session_id_: this.sid })
    } catch {}
    this.sid = null
    local.removeItem(LS_SID)
    local.removeItem(LS_CRED)
    this.auth = 'loggedOut'
    store.reset()
    this.emit()
  }

  async call<T = unknown>(method: string, params: Record<string, unknown> = {}, retry = true): Promise<T> {
    try {
      const r = (await this.transport.call(method, { ...params, _session_id_: this.sid ?? '' })) as T
      if (!this.connected) { this.connected = true; this.emit() }
      return r
    } catch (e) {
      if (e instanceof RpcError) {
        const lvl = e.userLevel
        if (e.code === 400 && lvl !== null && lvl > 0) {

          throw new RpcError(403, `Der Benutzer „${this.username}“ hat nicht genug Rechte (${lvl === 1 ? 'Gast' : 'Benutzer'}). Für die App wird ein Benutzer mit Administratorrechten gebraucht.`)
        }
        if (e.code === 400 && retry) {
          if (await this.relogin()) return this.call<T>(method, params, false)
          this.auth = 'loggedOut'
          this.stopPolling()
          this.emit()
        }
        if (e.code === -1 && this.connected) { this.connected = false; this.emit() }
      }
      throw e
    }
  }

  async script(text: string): Promise<string> {
    return (await this.call<string>('ReGa.runScript', { script: text })) ?? ''
  }

  async boot() {
    if (!this.sid && !local.getItem(LS_CRED)) {
      this.auth = 'loggedOut'
      this.emit()
      return
    }
    try {
      if (!this.sid) throw new RpcError(400, 'no session')
      await this.call('Session.renew')
      this.auth = 'loggedIn'
      this.emit()
      await this.start()
    } catch (e) {
      if (this.auth !== 'loggedIn') {
        this.auth = 'loggedOut'
        this.error = e instanceof RpcError && e.code === -1 ? e.message : null
        this.emit()
      }
    }
  }

  async start() {
    this.loadError = null
    this.loading = true
    this.emit()
    try {
      await this.reload()
    } catch (e) {
      this.loading = false
      if (this.auth !== 'loggedIn') return
      this.loadError = { message: e instanceof Error ? e.message : String(e), excerpt: e instanceof RpcError ? e.excerpt : undefined }
      this.emit()
      return
    }
    this.loading = false
    this.emit()
    this.startPolling()
    if (this.renewTimer) clearInterval(this.renewTimer)
    this.renewTimer = window.setInterval(() => this.call('Session.renew').catch(() => {}), 120_000)
  }

  async reload() {
    const s = normalizeStructure(parseScriptJson<Structure>(await this.script(scripts.structure())))
    this.since = s.now - 1
    store.setStructure(s)
  }

  startPolling() {
    this.stopPolling()
    const tick = async () => {
      if (document.visibilityState === 'visible' && this.auth === 'loggedIn') await this.poll()
      this.pollTimer = window.setTimeout(tick, 2500)
    }
    this.pollTimer = window.setTimeout(tick, 2500)
  }

  stopPolling() {
    if (this.pollTimer) clearTimeout(this.pollTimer)
    this.pollTimer = null
  }

  async poll() {
    if (this.polling) return
    this.polling = true
    try {
      const u = normalizeValues(parseScriptJson<ValuesUpdate>(await this.script(scripts.values(this.since))))
      this.since = u.now - 1
      store.applyValues(u)
    } catch {} finally {
      this.polling = false
    }
  }

  soon() {
    window.setTimeout(() => this.poll(), 450)
    window.setTimeout(() => this.poll(), 1500)
  }

  async setValue(ch: Channel, key: string, value: Scalar, opts: { optimistic?: boolean } = {}) {
    const dp: RawDatapoint | undefined = ch.dps[key]
    const type = dp ? dpType(dp) : typeof value === 'boolean' ? 'bool' : typeof value === 'number' ? (Number.isInteger(value) ? 'int' : 'double') : 'string'
    if (dp && opts.optimistic !== false && (dp.o & 1)) store.setLocal(dp.id, value)
    await this.call('Interface.setValue', { interface: ch.device.if, address: ch.a, valueKey: key, type, value: type === 'bool' ? Boolean(value) : value })
    this.soon()
  }

  async runProgram(id: number) {
    await this.call('Program.execute', { id: String(id) })
    this.soon()
  }

  async programActive(id: number, active: boolean) {
    store.patch((s) => ({ ...s, programs: s.programs.map((p) => (p.id === id ? { ...p, a: active } : p)) }))
    await this.script(scripts.programActive(id, active))
  }

  async deleteProgram(id: number) {
    await this.script(scripts.programDelete(id))
    store.patch((s) => ({ ...s, programs: s.programs.filter((p) => p.id !== id) }))
  }

  async setSysvar(id: number, v: boolean | number | string) {
    store.setLocalSysvar(id, v)
    await this.script(scripts.setSysvar(id, v))
    this.soon()
  }

  async createSysvar(...a: Parameters<typeof scripts.createSysvar>) {
    await this.script(scripts.createSysvar(...a))
    await this.reload()
  }

  async deleteSysvar(id: number) {
    await this.script(scripts.deleteSysvar(id))
    await this.reload()
  }

  async ackServices(ids: number[]) {
    if (!ids.length) return
    await this.script(scripts.serviceAck(ids))
    this.soon()
  }

  async ackAlarm(id: number) {
    await this.script(scripts.alarmAck(id))
    this.soon()
  }

  async rename(id: number, name: string) {
    await this.script(scripts.rename(id, name))
    await this.reload()
  }

  async setFavorite(ch: Channel, fav: boolean) {
    const favs = [...store.snap.channels.values()].filter((c) => c.fav)
    const order = fav ? Math.max(0, ...favs.map((c) => Number(c.fav) || 0)) + 1 : null
    await this.script(scripts.favorite(ch.id, order))
    await this.reload()
  }

  async reorderFavorites(ids: number[]) {
    await this.script(ids.map((id, i) => scripts.favorite(id, i + 1)).join('\n'))
    await this.reload()
  }

  async groupMember(groupId: number, chId: number, add: boolean) {
    await this.script(scripts.groupMember(groupId, chId, add))
  }

  async createGroup(kind: 'room' | 'func', name: string) {
    await this.script(scripts.createGroup(kind, name))
    await this.reload()
  }

  async deleteGroup(kind: 'room' | 'func', id: number) {
    await this.script(scripts.deleteGroup(kind, id))
    await this.reload()
  }

  async channelVisible(chId: number, visible: boolean) {
    await this.script(scripts.channelVisible(chId, visible))
  }

  async deviceReady(devId: number) {
    await this.script(scripts.deviceReady(devId))
    await this.reload()
  }

  async deleteDevice(iface: string, address: string, reset: boolean) {
    await this.call('Interface.deleteDevice', { interface: iface, address, flags: reset ? 1 : 0 })
    await this.reload()
  }

  async paramsetDescription(iface: string, address: string, key = 'MASTER') {

    return (await this.call<ParamDescription[]>('Interface.getParamsetDescription', { interface: iface, address, paramsetKey: key })) ?? []
  }
  async paramset(iface: string, address: string, key = 'MASTER') {
    return (await this.call<Record<string, string>>('Interface.getParamset', { interface: iface, address, paramsetKey: key })) ?? {}
  }
  async putParamset(iface: string, address: string, set: { name: string; type: string; value: string }[], key = 'MASTER') {
    await this.call('Interface.putParamset', { interface: iface, address, paramsetKey: key, set })
  }

  async installMode(iface: string, on: boolean, seconds = 60) {
    await this.call('Interface.setInstallModeHMIP', {
      installMode: on ? 'ALL' : 'STOP', interface: iface, on: on ? 'true' : 'false', time: on ? seconds : 0, address: '', key: '', keymode: '',
    })
  }
  async installModeLocal(iface: string, sgtin: string, key: string, seconds = 60) {
    let k = key.replace(/[-\s]/g, '').toUpperCase()
    if (k.length < 32) k = hmipKeyBase32ToBase16(k)
    await this.call('Interface.setInstallModeHMIP', {
      installMode: 'LOCAL', interface: iface, on: 'true', time: seconds, address: sgtin.replace(/[-\s]/g, '').toUpperCase(), key: k, keymode: 'LOCAL',
    })
  }
  async getInstallMode(iface: string) {
    return Number(await this.call('Interface.getInstallMode', { interface: iface })) || 0
  }

  async readProgram(id: number): Promise<PProgram> {
    return parseScriptJson<PProgram>(await this.script(readProgramScript(id)))
  }
  async saveProgram(p: PProgram): Promise<number> {
    const r = await this.script(writeProgramScript(p))
    const m = /^ok (\d+)/.exec(r)
    if (!m) throw new RpcError(-5, 'Programm konnte nicht gespeichert werden (Skriptfehler in der Zentrale).')
    await this.reload()
    return Number(m[1])
  }

  async linkInterfaces(): Promise<string[]> {
    const list = await this.call<{ name: string }[]>('Interface.listInterfaces').catch(() => [])
    return (list ?? []).map((i) => i.name).filter((n) => n !== 'VirtualDevices' && n !== 'CUxD')
  }
  async links(): Promise<{ iface: string; name: string; description: string; sender: string; receiver: string; flags: number }[]> {
    const per = await Promise.all((await this.linkInterfaces()).map(async (iface) => {
      try {
        const l = await this.within(this.call<{ name: string; description: string; sender: string; receiver: string; flags: number }[]>('Interface.getLinks', { interface: iface, address: '', flags: 0 }), 25000, [])
        return (l ?? []).filter((x) => !x.sender.startsWith('@') && !x.receiver.startsWith('@')).map((x) => ({ iface, ...x }))
      } catch { return []  }
    }))
    return per.flat()
  }

  private within<T>(p: Promise<T>, ms: number, fallback: T): Promise<T> {
    return Promise.race([p.catch(() => fallback), new Promise<T>((r) => setTimeout(() => r(fallback), ms))])
  }
  async deviceDescriptions(iface: string) {
    const roles = (r: unknown) => (Array.isArray(r) ? r.map(String) : typeof r === 'string' ? r.split(/\s+/).filter(Boolean) : [])
    const list = (await this.within(this.call<{ address: string; type: string; parent?: string; linkSourceRoles?: string[]; linkTargetRoles?: string[]; firmware?: string; availableFirmware?: string; updatable?: string; firmwareUpdateState?: string; children?: string[] }[]>('Interface.listDevices', { interface: iface }), 25000, [])) ?? []
    return list.map((d) => ({ ...d, linkSourceRoles: roles(d.linkSourceRoles), linkTargetRoles: roles(d.linkTargetRoles) }))
  }
  async addLink(iface: string, sender: string, receiver: string, name: string) {
    await this.call('Interface.addLink', { interface: iface, sender, receiver, name, description: '' })
  }
  async removeLink(iface: string, sender: string, receiver: string) {
    await this.call('Interface.removeLink', { interface: iface, sender, receiver })
  }
  async setLinkInfo(iface: string, sender: string, receiver: string, name: string, description: string) {
    await this.call('Interface.setLinkInfo', { interface: iface, sender, receiver, name, description })
  }

  async getSecurity() {
    const [ssh, auth, https, led, fw] = await Promise.all([
      this.call('CCU.getSSHState').catch(() => null),
      this.call('CCU.getAuthEnabled').catch(() => null),
      this.call('CCU.getHttpsRedirectEnabled').catch(() => null),
      this.call<{ serviceLedOn: boolean; alarmLedOn: boolean }>('CCU.getInfoLedConfig').catch(() => null),
      this.call<{ services: { id: string; access: string; ports: number[] }[]; ips: string[]; userports: number[]; mode: string }>('Firewall.getConfiguration').catch(() => null),
    ])
    const b = (v: unknown) => v === true || v === 1 || v === '1' || v === 'true'
    return { ssh: b(ssh), auth: b(auth), https: b(https), led, firewall: fw }
  }
  async setSSH(on: boolean) { await this.call('CCU.setSSH', { mode: on ? 'true' : 'false' }).catch((e) => { if (!(e instanceof RpcError && e.code === -2)) throw e }) }
  async setAuth(on: boolean) { await this.call('CCU.setAuthEnabled', { enabled: on ? 'true' : 'false' }) }
  async setHttpsRedirect(on: boolean) { await this.call('CCU.setHttpsRedirectEnabled', { enabled: on ? 'true' : 'false' }) }
  async setInfoLed(service: boolean, alarm: boolean) { await this.call('CCU.setInfoLedConfig', { serviceLedOn: String(service), alarmLedOn: String(alarm) }) }
  async setFirewall(cfg: { services: { id: string; access: string }[]; ips: string[]; userports: number[]; mode: string }) {
    await this.call('Firewall.setConfiguration', { services: cfg.services.map((s) => ({ name: s.id, access: s.access })), ips: cfg.ips, userports: cfg.userports, mode: cfg.mode })
  }
  async restartReGa() { await this.call('CCU.restartReGa').catch(() => {}) }
  async updateDeviceFirmware(iface: string, address: string) { await this.call('Interface.updateFirmware', { interface: iface, device: address }) }
  async refreshFirmwareList(iface: string) { await this.call('Interface.refreshDeployedDeviceFirmwareList', { interface: iface }).catch(() => {}) }
  sessionUrl(path: string) { return `${path}${path.includes('?') ? '&' : '?'}sid=@${this.sid}@` }

  async systemInfo() {
    const [version, serial, ifaces] = await Promise.all([
      this.call<string>('CCU.getVersion').catch(() => ''),
      this.call<string>('CCU.getSerial').catch(() => ''),
      this.call<{ name: string; port: number; info: string }[]>('Interface.listInterfaces').catch(() => []),
    ])
    return { version, serial, ifaces }
  }
}

export const ccu = new Ccu()

export function hmipKeyBase32ToBase16(input: string): string {
  const CHARS = '0123456789ABCEFGHJKLMNPQRSTUWXYZ'
  const out = new Uint8Array(16)
  let value = 0, bits = 0, byte = out.length - 1
  for (let i = input.length - 1; i >= 0; i--) {
    const idx = CHARS.indexOf(input.charAt(i))
    if (idx >= 0) value |= idx << bits
    bits += 5
    while (bits > 8 && byte >= 0) {
      out[byte] = value & 0xff
      value >>= 8
      bits -= 8
      byte--
    }
  }
  return [...out].map((b) => b.toString(16).padStart(2, '0')).join('').toUpperCase()
}
