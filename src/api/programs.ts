import programHms from '../rega/program.hms?raw'
import { regaStr } from './scripts'

export const LVT = { device: 18, sysvar: 19, time: 24 } as const
export const PARAM = { device: 18, sysvar: 19, script: 20 } as const
export const TRIGGER = { change: 4, update: 13, check: 15 } as const
export const DELAY = 28
export const SPECIAL = 35

export interface TimeModule {
  id: number
  type: number
  time: string
  dur: number
  wd: number
  period: number
  rep: number
  cnt: number
  begin: string
  end: string
  sot: number
}

export interface PCond {
  op: number
  lvt: number
  lv: string
  cc: number
  ct: number
  ct2: number
  rv1t: number
  rv2t: number
  rv1: string
  rv2: string
  tm?: TimeModule
}

export interface PAction {
  p: number
  ch: number
  dp: number
  vt: number
  vpt: number
  v: string
  vp: string
}

export interface PGroup { op: number; s: PCond[] }
export interface PRule { id?: number; elseif: boolean; groups: PGroup[]; dest: { brk: boolean; a: PAction[] } | null }
export interface PProgram { id: number; n: string; i: string; a: boolean; vis: boolean; rules: PRule[] }

export const readProgramScript = (id: number) => `integer iPrg = ${Math.trunc(id)};\n` + programHms

const lit = (s: string) => regaStr(s)
const num = (n: number) => String(Number.isFinite(n) ? n : 0)

function valueLiteral(vt: number, v: string): string {
  if (vt === 2) return v === 'true' || v === '1' ? '1' : '0'
  if (vt === 4 || vt === 6) return num(Number(v))
  if (vt === 16) return num(Math.trunc(Number(v)))
  return lit(v)
}

export function today() {
  const d = new Date()
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

function timeModuleScript(tm: TimeModule): string[] {
  const end = !tm.end || tm.end <= '1970-01-02' ? '0' : tm.end
  return [

    'oTm = dom.CreateObject(OT_CALENDARDP, "Zeitmodul"); dom.GetObject(ID_CALENDARDPS).Add(oTm);',
    `oTm.TimerType(${num(tm.type)}); oTm.Time(${lit('2007-01-01 ' + (tm.time.length === 5 ? tm.time + ':00' : tm.time))}); oTm.CalDuration(${num(tm.dur)});`,
    `oTm.CalRepeatTime(${lit(tm.type === 8 ? tm.begin : '')}); oTm.Weekdays(${num(tm.wd)}); oTm.Period(${num(tm.period)}); oTm.CalRepetitionValue(${num(tm.rep)});`,
    `oTm.Begin(${lit(tm.begin || today())}); oTm.CalRepetitionCount(${num(tm.cnt)}); oTm.End(${lit(end)}); oTm.SunOffsetType(${num(tm.sot)});`,
  ]
}

export function writeProgramScript(p: PProgram): string {
  const L: string[] = [
    `! @op ${JSON.stringify({ op: 'programSave', program: p })}`,
    'object oP; object oR; object oRR; object oC; object oS; object oD; object oA; object oTm; integer n; integer g;',
  ]
  if (p.id > 0) L.push(`oP = dom.GetObject(${Math.trunc(p.id)});`)
  else L.push('oP = dom.CreateObject(OT_PROGRAM); dom.GetObject(ID_PROGRAMS).Add(oP.ID());')
  L.push(
    'if (oP) {',
    `oP.Name(${lit(p.n)}); oP.PrgInfo(${lit(p.i)}); oP.Active(${p.a}); oP.Visible(${p.vis});`,
    'oR = oP.Rule();',

    'if (oR.RuleSubRule()) { oR.RuleDelSubRule(); }',
    'n = oR.RuleConditions().Count(); g = 0;',
    'while ((n > 0) && (g < 200)) { oR.RuleDelCondition(oR.RuleCondition(0).ID()); n = oR.RuleConditions().Count(); g = g + 1; }',
    'oD = oR.RuleDestination(); n = oD.DestSingleCount(); g = 0;',
    'while ((n > 0) && (g < 200)) { oD.DestDelSingle(oD.DestSingleDestination(0).ID()); n = oD.DestSingleCount(); g = g + 1; }',
    'oRR = oR;',
  )
  p.rules.forEach((rule, ri) => {
    if (ri > 0) L.push('oRR = oRR.RuleCreateSubRule();')
    L.push(`oRR.ElseIfFlag(${ri === 0 ? true : rule.elseif});`)
    if (ri === 0 || rule.elseif) {
      for (const grp of rule.groups) {
        if (!grp.s.length) continue
        L.push(`oC = oRR.RuleAddCondition(); oC.CndOperatorType(${num(grp.op || 2)});`)
        grp.s.forEach((c, ci) => {
          L.push(`oS = oC.CndAddSingle(); oS.OperatorType(${num(ci === 0 ? c.op || 1 : grp.s[0].op || 1)});`)
          if (c.lvt === LVT.time && c.tm) {
            L.push(...timeModuleScript(c.tm))
            L.push(`oS.LeftValType(ivtCurrentDate); oS.RightVal1ValType(ivtObjectId); oS.RightVal1(oTm.ID()); oS.ConditionType2(${num(c.ct2 === 15 ? 15 : 13)});`)
          } else {
            L.push(`oS.LeftValType(${num(c.lvt)}); oS.LeftVal(${lit(c.lv)});`)
            if (c.lvt === LVT.device) L.push(`oS.ConditionChannel(${lit(String(c.cc))});`)
            L.push(`oS.ConditionType(${lit(String(c.ct))});`)
            if (c.rv1t === SPECIAL) L.push(`oS.RightVal1ValType(ivtSpecialValue);`)
            L.push(`oS.RightVal1(${lit(c.rv1)});`)
            if ([6, 7].includes(c.ct)) L.push(`oS.RightVal2(${lit(c.rv2)});`)
            L.push(`oS.ConditionType2(${lit(String(c.ct2 || 4))});`)
          }
        })
      }
    }
    const dest = rule.dest ?? { brk: false, a: [] }
    L.push(`oD = oRR.RuleDestination(); oD.BreakOnRestart(${dest.brk});`)
    for (const a of dest.a) {
      L.push(`oA = oD.DestAddSingle(); oA.DestinationParam(${num(a.p)});`)
      if (a.p === PARAM.script) {
        L.push(`oA.DestinationValueType(ivtString); oA.DestinationValue(${lit(a.v)});`)
      } else {
        if (a.p === PARAM.device) L.push(`oA.DestinationChannel(${num(a.ch)});`)
        L.push(`oA.DestinationDP(${num(a.dp)}); oA.DestinationValueType(${num(a.vt)}); oA.DestinationValue(${valueLiteral(a.vt, a.v)});`)
      }
      if (a.vpt === DELAY && a.vp) L.push(`oA.DestinationValueParamType(ivtDelay); oA.DestinationValueParam(${lit(a.vp)});`)
      else L.push('oA.DestinationValueParamType(ivtEmpty);')
    }
  })
  L.push('oP.ProgramUpdate();', 'Write("ok " # oP.ID());', '}')
  return L.join('\n')
}

export function emptyProgram(): PProgram {
  return { id: 0, n: 'Neues Programm', i: '', a: true, vis: true, rules: [{ elseif: true, groups: [], dest: { brk: false, a: [] } }] }
}

export function delayToSeconds(vp: string): number {
  const [h, m, s] = vp.split(':').map((x) => Number(x) || 0)
  return h * 3600 + m * 60 + s
}

export function secondsToDelay(sec: number): string {
  const h = Math.floor(sec / 3600), m = Math.floor((sec % 3600) / 60), s = Math.floor(sec % 60)
  return [h, m, s].map((x) => String(x).padStart(2, '0')).join(':')
}
