export type Scalar = number | boolean | string | null

export interface RawDatapoint {
  id: number
  k: string
  t: number
  s: number
  o: number
  u: string
  mi?: number | null
  ma?: number | null
  l?: string
  v: Scalar
  ts: number
}

export interface RawChannel {
  id: number
  n: string
  a: string
  i: number
  t: string
  d: number
  vis: boolean
  fav?: string
  dp: RawDatapoint[]
}

export interface RawDevice {
  id: number
  n: string
  a: string
  t: string
  if: string
  r: boolean
  ch: RawChannel[]
}

export interface RawGroup {
  id: number
  n: string
  i: string
  c: number[]
}

export interface RawProgram {
  id: number
  n: string
  i: string
  a: boolean
  vis: boolean
  in: boolean
  lt: number
}

export interface RawSysvar {
  id: number
  n: string
  t: number
  s: number
  i: string
  u: string
  mi?: number | null
  ma?: number | null
  l?: string
  n0?: string
  n1?: string
  al?: number
  v: Scalar
  ts: number
  vis: boolean
  in: boolean
  ch: number
}

export interface RawService {
  id: number
  n: string
  tr: number
  ts: number
  lt: number
}

export interface Structure {
  v: number
  now: number
  rooms: RawGroup[]
  funcs: RawGroup[]
  devices: RawDevice[]
  programs: RawProgram[]
  sysvars: RawSysvar[]
  services: RawService[]
}

export interface ValuesUpdate {
  now: number
  dp: [number, Scalar, number][]
  sv: ([number, Scalar, number] | [number, Scalar, number, number])[]
  prg: [number, boolean, number][]
  svc: RawService[]
}

export interface Channel extends RawChannel {
  device: Device
  dps: Record<string, RawDatapoint>
  rooms: number[]
  funcs: number[]
}

export interface Device extends Omit<RawDevice, 'ch'> {
  channels: Channel[]
}

export type ParamType = 'BOOL' | 'INTEGER' | 'FLOAT' | 'ENUM' | 'ACTION' | 'STRING'

export interface ParamDescription {
  NAME: string
  TYPE: ParamType
  OPERATIONS: string
  FLAGS: string
  DEFAULT: string
  MIN: string
  MAX: string
  UNIT: string
  VALUE_LIST?: string
  SPECIAL?: string
  TAB_ORDER?: string
}
