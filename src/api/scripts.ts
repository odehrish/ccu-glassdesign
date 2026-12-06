import structureHms from '../rega/structure.hms?raw'
import valuesHms from '../rega/values.hms?raw'

export function regaStr(s: string): string {
  return '"' + s.replace(/\\/g, '\\\\').replace(/"/g, '\\"').replace(/\r?\n/g, '\\n') + '"'
}

const int = (n: number) => {
  const v = Math.trunc(Number(n))
  if (!Number.isFinite(v)) throw new Error('Ungültige ID')
  return v
}

const op = (o: object) => `! @op ${JSON.stringify(o)}\n`

export const scripts = {
  structure: () => structureHms,
  values: (since: number) => `integer iSince = ${int(since)};\n` + valuesHms,

  rename: (id: number, name: string) =>
    op({ op: 'rename', id, name }) + `object o = dom.GetObject(${int(id)}); if (o) { o.Name(${regaStr(name)}); Write("ok"); }`,

  setSysvar: (id: number, v: boolean | number | string) =>
    op({ op: 'setSysvar', id, v }) +
    `object o = dom.GetObject(${int(id)}); if (o) { o.State(${typeof v === 'string' ? regaStr(v) : typeof v === 'boolean' ? String(v) : String(Number(v))}); Write("ok"); }`,

  programActive: (id: number, active: boolean) =>
    op({ op: 'programActive', id, active }) + `object o = dom.GetObject(${int(id)}); if (o) { o.Active(${active}); Write("ok"); }`,

  programDelete: (id: number) =>
    op({ op: 'programDelete', id }) + `object o = dom.GetObject(${int(id)}); if (o) { if (o.IsTypeOf(OT_PROGRAM)) { dom.DeleteObject(o.ID()); Write("ok"); } }`,

  serviceAck: (ids: number[]) =>
    op({ op: 'serviceAck', ids }) + ids.map((id) => `o = dom.GetObject(${int(id)}); if (o) { o.AlReceipt(); }`).join('\n').replace(/^/, 'object o;\n') + '\nWrite("ok");',

  alarmAck: (id: number) => op({ op: 'alarmAck', id }) + `object o = dom.GetObject(${int(id)}); if (o) { o.AlReceipt(); Write("ok"); }`,

  favorite: (chId: number, order: number | null) =>
    op({ op: 'favorite', id: chId, order }) +
    `object o = dom.GetObject(${int(chId)});
if (o) {
  string s = o.MetaData("glassdesignFav");
  ${order === null ? 'if (s) { o.RemoveMetaData("glassdesignFav"); }' : `if (s) { o.MetaData("glassdesignFav", "${int(order)}"); } else { o.AddMetaData("glassdesignFav", "${int(order)}"); }`}
  Write("ok");
}`,

  deviceReady: (devId: number) =>
    op({ op: 'deviceReady', id: devId }) +
    `object d = dom.GetObject(${int(devId)});
if (d) {
  string c; foreach(c, d.Channels()) { object k = dom.GetObject(c); if (k) { k.ReadyConfig(true); } }
  d.ReadyConfig(true, false);
  Write("ok");
}`,

  createSysvar: (name: string, kind: 'bool' | 'number' | 'enum' | 'string', opts: { n0?: string; n1?: string; min?: number; max?: number; unit?: string; list?: string; info?: string }) => {
    const lines = [op({ op: 'createSysvar', name, kind, opts }), 'object o = dom.CreateObject(OT_VARDP);', `o.Name(${regaStr(name)});`]
    if (kind === 'bool') lines.push('o.ValueType(ivtBinary); o.ValueSubType(istBool);', `o.ValueName0(${regaStr(opts.n0 ?? 'falsch')}); o.ValueName1(${regaStr(opts.n1 ?? 'wahr')});`, 'o.State(false);')
    if (kind === 'number') lines.push('o.ValueType(ivtFloat); o.ValueSubType(istGeneric);', `o.ValueMin(${Number(opts.min ?? 0)}); o.ValueMax(${Number(opts.max ?? 100)});`, `o.ValueUnit(${regaStr(opts.unit ?? '')});`, `o.State(${Number(opts.min ?? 0)});`)
    if (kind === 'enum') lines.push('o.ValueType(ivtInteger); o.ValueSubType(istEnum);', `o.ValueList(${regaStr(opts.list ?? '')});`, 'o.State(0);')
    if (kind === 'string') lines.push('o.ValueType(ivtString); o.ValueSubType(istChar8859);', 'o.State("");')
    if (opts.info) lines.push(`o.DPInfo(${regaStr(opts.info)});`)
    lines.push('dom.GetObject(ID_SYSTEM_VARIABLES).Add(o.ID());', 'Write(o.ID());')
    return lines.join('\n')
  },

  deleteSysvar: (id: number) =>
    op({ op: 'deleteSysvar', id }) + `object o = dom.GetObject(${int(id)}); if (o) { dom.GetObject(ID_SYSTEM_VARIABLES).Remove(o.ID()); dom.DeleteObject(o.ID()); Write("ok"); }`,

  createGroup: (kind: 'room' | 'func', name: string) =>
    op({ op: 'createGroup', kind, name }) +
    `object o = dom.CreateObject(OT_ENUM); o.Name(${regaStr(name)}); dom.GetObject(${kind === 'room' ? 'ID_ROOMS' : 'ID_FUNCTIONS'}).Add(o.ID()); Write(o.ID());`,

  deleteGroup: (kind: 'room' | 'func', id: number) =>
    op({ op: 'deleteGroup', kind, id }) +
    `object o = dom.GetObject(${int(id)}); if (o) { dom.GetObject(${kind === 'room' ? 'ID_ROOMS' : 'ID_FUNCTIONS'}).Remove(o.ID()); dom.DeleteObject(o.ID()); Write("ok"); }`,

  groupMember: (groupId: number, chId: number, add: boolean) =>
    op({ op: 'groupMember', group: groupId, id: chId, add }) +
    `object g = dom.GetObject(${int(groupId)}); object c = dom.GetObject(${int(chId)}); if (g && c) { ${add ? 'g.Add(c.ID());' : 'g.Remove(c.ID());'} Write("ok"); }`,

  channelVisible: (chId: number, visible: boolean) =>
    op({ op: 'channelVisible', id: chId, visible }) + `object o = dom.GetObject(${int(chId)}); if (o) { o.Visible(${visible}); Write("ok"); }`,
}
