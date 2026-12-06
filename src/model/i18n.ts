import names from '../assets/translate_names.json'
import deviceNames from '../assets/device_names.json'

const NAMES = names as Record<string, string>
const DEVICE_NAMES = deviceNames as Record<string, string>

export function tr(name: string | undefined | null): string {
  if (!name) return ''
  const m = /^\$\{([^}]+)\}$/.exec(name)
  const key = m ? m[1] : name
  return NAMES[key] ?? (m ? key : name)
}

export function deviceTypeName(type: string): string {
  return DEVICE_NAMES[type] ?? ''
}

const PARAM_LABELS: Record<string, string> = {
  STATE: 'Zustand', LEVEL: 'Position', LEVEL_2: 'Lamellen', STOP: 'Stopp', ON_TIME: 'Einschaltdauer', RAMP_TIME: 'Rampenzeit',
  ACTUAL_TEMPERATURE: 'Ist-Temperatur', SET_POINT_TEMPERATURE: 'Solltemperatur', SET_TEMPERATURE: 'Solltemperatur',
  HUMIDITY: 'Luftfeuchte', SET_POINT_MODE: 'Modus', CONTROL_MODE: 'Modus', BOOST_MODE: 'Boost', BOOST_TIME: 'Boost-Restzeit',
  WINDOW_STATE: 'Fensterzustand', VALVE_STATE: 'Ventilzustand', PARTY_MODE: 'Party-Modus', ACTIVE_PROFILE: 'Aktives Profil',
  FROST_PROTECTION: 'Frostschutz', MOTION: 'Bewegung', ILLUMINATION: 'Helligkeit', MOTION_DETECTION_ACTIVE: 'Bewegungserkennung',
  RESET_MOTION: 'Bewegung zurücksetzen', POWER: 'Leistung', ENERGY_COUNTER: 'Energiezähler', VOLTAGE: 'Spannung',
  CURRENT: 'Strom', FREQUENCY: 'Frequenz', PRESS_SHORT: 'Kurzer Tastendruck', PRESS_LONG: 'Langer Tastendruck',
  SMOKE_DETECTOR_ALARM_STATUS: 'Alarmstatus', SMOKE_DETECTOR_COMMAND: 'Befehl', LOCK_STATE: 'Schlosszustand',
  LOCK_TARGET_LEVEL: 'Schloss', ACTIVITY_STATE: 'Aktivität', LEVEL_STATUS: 'Positionsstatus', PROCESS: 'Vorgang',
  UNREACH: 'Erreichbarkeit', STICKY_UNREACH: 'Kommunikationsstörung (gespeichert)', LOW_BAT: 'Batterie', LOWBAT: 'Batterie',
  CONFIG_PENDING: 'Konfiguration ausstehend', RSSI_DEVICE: 'Empfangsstärke Gerät', RSSI_PEER: 'Empfangsstärke Zentrale',
  OPERATING_VOLTAGE: 'Betriebsspannung', DUTY_CYCLE: 'Duty Cycle', UPDATE_PENDING: 'Update verfügbar', SABOTAGE: 'Sabotage',
  INHIBIT: 'Sperre', WORKING: 'In Betrieb', DIRECTION: 'Richtung', ERROR: 'Fehler', AUTO_MODE: 'Automatik',
  MANU_MODE: 'Manuell', BATTERY_STATE: 'Batteriespannung', FAULT_REPORTING: 'Fehlermeldung', WATERLEVEL_DETECTED: 'Wasserstand',
  WATER_DETECTION: 'Wasser erkannt', MOISTURE_DETECTED: 'Feuchtigkeit erkannt', SUNSHINEDURATION: 'Sonnenscheindauer',
  WIND_SPEED: 'Windgeschwindigkeit', RAIN_COUNTER: 'Regenmenge', RAINING: 'Regen', BRIGHTNESS: 'Helligkeit',
  TEMPERATURE: 'Temperatur', COLOR: 'Farbe', ERROR_OVERHEAT: 'Übertemperatur', ERROR_OVERLOAD: 'Überlast',

  ROUTER_MODULE_ENABLED: 'Router-Funktion', LOCAL_RESET_DISABLED: 'Lokales Zurücksetzen sperren',
  STATUSINFO_MINDELAY: 'Statusmeldung Mindestverzögerung', TX_MINDELAY: 'Sendeverzögerung', TEMPERATURE_OFFSET: 'Temperatur-Offset',
  BOOST_TIME_PERIOD: 'Boost-Dauer', TEMPERATURE_WINDOW_OPEN: 'Fenster-auf-Temperatur', CHILDREN_LOCK: 'Bediensperre',
  DISPLAY_MODE: 'Anzeige', REFERENCE_RUNNING_TIME_BOTTOM_TOP: 'Fahrzeit unten → oben',
  REFERENCE_RUNNING_TIME_TOP_BOTTOM: 'Fahrzeit oben → unten', ENDPOSITION_AUTO_DETECT: 'Endlagen automatisch erkennen',
  POWERUP_JUMPTARGET: 'Verhalten nach Stromausfall', POWERUP_ACTION: 'Verhalten nach Stromausfall',
}

const LINK_PART: Record<string, string> = {
  ON_TIME: 'Einschaltdauer', OFF_TIME: 'Ausschaltdauer', ON_LEVEL: 'Pegel bei Ein', OFF_LEVEL: 'Pegel bei Aus', ACTION_TYPE: 'Aktion',
  RAMP_ON_TIME: 'Rampenzeit Ein', RAMP_OFF_TIME: 'Rampenzeit Aus', ONDELAY_TIME: 'Einschaltverzögerung', OFFDELAY_TIME: 'Ausschaltverzögerung',
  ON_DELAY_TIME: 'Einschaltverzögerung', OFF_DELAY_TIME: 'Ausschaltverzögerung', ON_TIME_MODE: 'Einschaltdauer-Modus', OFF_TIME_MODE: 'Ausschaltdauer-Modus',
  DIM_MAX_LEVEL: 'Maximale Helligkeit', DIM_MIN_LEVEL: 'Minimale Helligkeit', DIM_STEP: 'Dimmschritt', MULTIEXECUTE: 'Mehrfachausführung',
  CT_ON: 'Bedingung Ein', CT_OFF: 'Bedingung Aus', COND_VALUE_LO: 'Schwelle unten', COND_VALUE_HI: 'Schwelle oben', PROFILE_ACTION_TYPE: 'Aktion',
  TIMEOUT: 'Zeitlimit', REFERENCE_RUNNING_TIME_BOTTOM_TOP: 'Fahrzeit hoch', REFERENCE_RUNNING_TIME_TOP_BOTTOM: 'Fahrzeit runter',
}
export function paramLabel(key: string): string {
  if (PARAM_LABELS[key]) return PARAM_LABELS[key]
  const m = /^(SHORT|LONG)_(.+)$/.exec(key)
  if (m && LINK_PART[m[2]]) return `${m[1] === 'SHORT' ? 'Kurz' : 'Lang'}: ${LINK_PART[m[2]]}`
  if (LINK_PART[key]) return LINK_PART[key]
  const s = key.toLowerCase().replace(/_/g, ' ')
  return s.charAt(0).toUpperCase() + s.slice(1)
}

const ENUM_LABELS: Record<string, string> = {
  CLOSED: 'Geschlossen', OPEN: 'Offen', TILTED: 'Gekippt', UNKNOWN: 'Unbekannt', UP: 'Hoch', DOWN: 'Runter', STABLE: 'Ruhig',
  NONE: 'Keine', UNDEFINED: 'Unbestimmt', LOCKED: 'Verriegelt', UNLOCKED: 'Entriegelt', IDLE_OFF: 'Ruhe',
  PRIMARY_ALARM: 'Rauchalarm', SECONDARY_ALARM: 'Alarm (weitergeleitet)', INTRUSION_ALARM: 'Einbruchalarm', NORMAL: 'Normal',
  NO_ERROR: 'Kein Fehler', SABOTAGE: 'Sabotage', NO_FAULT: 'Kein Fehler', LOWBAT: 'Batterie schwach', STATE_NOT_AVAILABLE: 'Nicht verfügbar',
  RUN_TO_START: 'Fährt in Startposition', WAIT_FOR_ADAPTION: 'Wartet auf Adaption', ADAPTION_IN_PROGRESS: 'Adaption läuft',
  ADAPTION_DONE: 'Adaptiert', TOO_TIGHT: 'Zu schwergängig', ADJUSTMENT_TOO_BIG: 'Stellbereich zu groß',
  ADJUSTMENT_TOO_SMALL: 'Stellbereich zu klein', ERROR_POSITION: 'Positionsfehler', NOT_STABLE: 'In Bewegung',
  NO_ACTION: 'Keine Aktion', TOGGLE: 'Umschalten', UPDIM: 'Hochdimmen', DOWNDIM: 'Runterdimmen', TOGGLEDIM: 'Dimmen (wechselnd)', JUMP_TO_TARGET: 'Zielzustand', TOGGLE_TO_COUNTER: 'Umschalten (Zähler)', TOGGLE_INVERS_TO_COUNTER: 'Umschalten (Zähler invers)', ABSOLUTE: 'Absolut', MINIMAL: 'Minimal',
  ACTUAL_VALUE: 'Ist-Wert', SET_POINT: 'Soll-Wert', OFF: 'Aus', ON: 'Ein', OFF_DELAY: 'Aus (verzögert)', ON_DELAY: 'Ein (verzögert)',
  POWERUP_OFF: 'Aus', POWERUP_ON: 'Ein', 'AUTO-MODE': 'Automatik', 'MANU-MODE': 'Manuell', 'PARTY-MODE': 'Party', 'BOOST-MODE': 'Boost',
  OVERFLOW: 'Überlauf', RESERVED_ALARM_OFF: 'Alarm aus', INTRUSION_ALARM_OFF: 'Einbruchalarm aus', SMOKE_TEST: 'Rauchtest',
  COMMUNICATION_TEST: 'Kommunikationstest', COMMUNICATION_TEST_REPEATED: 'Kommunikationstest (wiederholt)',
  VALVE_TIGHT: 'Ventil schwergängig', ADJUSTING_RANGE_TOO_LARGE: 'Stellbereich zu groß', ADJUSTING_RANGE_TOO_SMALL: 'Stellbereich zu klein',
  COMMUNICATION_ERROR: 'Kommunikationsfehler', VALVE_ERROR_POSITION: 'Ventilpositionsfehler',
}

export function enumLabel(v: string): string {
  return ENUM_LABELS[v] ?? (v ? v.charAt(0) + v.slice(1).toLowerCase().replace(/_/g, ' ') : '')
}

const SERVICE_TEXT: Record<string, string> = {
  UNREACH: 'Kommunikation gestört', STICKY_UNREACH: 'Kommunikation war gestört', LOW_BAT: 'Batterie schwach', LOWBAT: 'Batterie schwach',
  CONFIG_PENDING: 'Konfiguration ausstehend', UPDATE_PENDING: 'Firmware-Update verfügbar', DUTY_CYCLE: 'Duty Cycle erreicht',
  SABOTAGE: 'Sabotage erkannt', ERROR_CODE: 'Fehler', DEVICE_IN_BOOTLOADER: 'Gerät im Bootloader', ERROR_OVERHEAT: 'Übertemperatur',
  ERROR_OVERLOAD: 'Überlast', ERROR_POWER: 'Stromversorgung gestört', ERROR_REDUCED: 'Leistung reduziert', OPERATING_VOLTAGE_STATUS: 'Spannung kritisch',
  ERROR_NON_FLAT_POSITIONING: 'Nicht waagerecht montiert', MOUNTING_MODULE_ERROR: 'Montagefehler', FAULT_REPORTING: 'Störung',
}

export function serviceKey(name: string): string {
  const m = /\.([A-Z0-9_]+)$/.exec(name)
  return m ? m[1] : name
}

export function serviceText(name: string): string {
  const k = serviceKey(name)
  return SERVICE_TEXT[k] ?? paramLabel(k)
}

export const NON_ACK_SERVICES = new Set(['UNREACH', 'LOW_BAT', 'LOWBAT', 'CONFIG_PENDING', 'UPDATE_PENDING', 'DUTY_CYCLE'])

export const IFACE_LABEL: Record<string, string> = {
  'HmIP-RF': 'Homematic IP', 'BidCos-RF': 'Homematic', 'BidCos-Wired': 'Homematic Wired', VirtualDevices: 'Virtuelle Geräte', 'HmIP-Wired': 'Homematic IP Wired',
}
