/**
 * Convierte el estado que devuelve Shelly Cloud en una lista de valores legibles.
 * `key` identifica el valor de forma estable (es lo que guardan los paneles SCADA).
 */
export type Valor = { key: string; label: string; texto: string };

const num = (unidad: string, dec = 1, factor = 1) => (v: any) =>
  typeof v === 'number' && Number.isFinite(v)
    ? `${(v * factor).toLocaleString('es-ES', { maximumFractionDigits: dec })} ${unidad}`.trim()
    : null;
const bool = (si: string, no: string) => (v: any) => (typeof v === 'boolean' ? (v ? si : no) : null);
const encendido = bool('Encendido', 'Apagado');
const alarma = bool('Alarma', 'Normal');

const POSICIONES: Record<string, string> = {
  open: 'Abierto', opening: 'Abriendo', closed: 'Cerrado', close: 'Cerrado',
  closing: 'Cerrando', stopped: 'Parado', stop: 'Parado', calibrating: 'Calibrando',
};
const posicion = (v: any) => (typeof v === 'string' ? POSICIONES[v] || v : null);

type Campo = [ruta: string, label: string, formato: (v: any) => string | null];

const W = num('W');
const V = num('V');
const A = num('A', 2);
const KWH = num('kWh', 2, 0.001); // llega en Wh
const KWH_MIN = num('kWh', 2, 1 / 60000); // Gen1: llega en vatios-minuto
const C = num('°C');
const PCT = num('%', 0);

const MEDIDA: Campo[] = [
  ['apower', 'Potencia', W], ['voltage', 'Tensión', V], ['current', 'Intensidad', A], ['aenergy.total', 'Energía', KWH],
];
const LUZ: Campo[] = [['output', 'Estado', encendido], ['brightness', 'Brillo', PCT], ...MEDIDA];

// Gen2 y posteriores: componentes "tipo:canal".
const COMPONENTES: Record<string, Campo[]> = {
  switch: [['output', 'Estado', encendido], ...MEDIDA, ['temperature.tC', 'Temperatura interna', C]],
  light: LUZ,
  rgb: LUZ,
  rgbw: LUZ,
  cct: LUZ,
  cover: [['state', 'Persiana', posicion], ['current_pos', 'Posición', PCT], ...MEDIDA],
  pm1: MEDIDA,
  em: [
    ['total_act_power', 'Potencia total', W], ['total_current', 'Intensidad total', A],
    ['a_act_power', 'Potencia fase A', W], ['b_act_power', 'Potencia fase B', W], ['c_act_power', 'Potencia fase C', W],
    ['a_voltage', 'Tensión fase A', V], ['b_voltage', 'Tensión fase B', V], ['c_voltage', 'Tensión fase C', V],
    ['a_current', 'Intensidad fase A', A], ['b_current', 'Intensidad fase B', A], ['c_current', 'Intensidad fase C', A],
  ],
  emdata: [['total_act', 'Energía total', KWH], ['total_act_ret', 'Energía devuelta', KWH]],
  em1: [['act_power', 'Potencia', W], ['voltage', 'Tensión', V], ['current', 'Intensidad', A]],
  em1data: [['total_act_energy', 'Energía', KWH], ['total_act_ret_energy', 'Energía devuelta', KWH]],
  temperature: [['tC', 'Temperatura', C]],
  humidity: [['rh', 'Humedad', PCT]],
  thermostat: [['current_C', 'Temperatura', C], ['target_C', 'Consigna', C], ['output', 'Demanda', encendido]],
  illuminance: [['lux', 'Luminosidad', num('lx', 0)]],
  voltmeter: [['voltage', 'Tensión', num('V', 2)]],
  input: [['state', 'Entrada', bool('Activa', 'Inactiva')], ['percent', 'Entrada analógica', PCT]],
  devicepower: [['battery.percent', 'Batería', PCT]],
  flood: [['alarm', 'Inundación', alarma]],
  smoke: [['alarm', 'Humo', alarma]],
};

// Gen1: listas por canal.
const LISTAS_GEN1: Record<string, Campo[]> = {
  relays: [['ison', 'Estado', encendido]],
  lights: [['ison', 'Estado', encendido], ['brightness', 'Brillo', PCT]],
  rollers: [['state', 'Persiana', posicion], ['current_pos', 'Posición', PCT], ['power', 'Potencia', W]],
  meters: [['power', 'Potencia', W], ['total', 'Energía', KWH_MIN]],
  emeters: [['power', 'Potencia', W], ['voltage', 'Tensión', V], ['current', 'Intensidad', A], ['total', 'Energía', KWH]],
  inputs: [['input', 'Entrada', (v) => (v === 1 ? 'Activa' : v === 0 ? 'Inactiva' : null)]],
};

// Gen1: valores sueltos en la raíz del estado.
const RAIZ_GEN1: Campo[] = [
  ['tmp.tC', 'Temperatura', C], ['hum.value', 'Humedad', PCT], ['lux.value', 'Luminosidad', num('lx', 0)],
  ['bat.value', 'Batería', PCT], ['flood', 'Inundación', alarma], ['smoke', 'Humo', alarma],
  ['sensor.state', 'Apertura', posicion], ['sensor.motion', 'Movimiento', bool('Detectado', 'Sin movimiento')],
  ['ext_temperature.0.tC', 'Sonda 1', C], ['ext_temperature.1.tC', 'Sonda 2', C], ['ext_temperature.2.tC', 'Sonda 3', C],
];

const leer = (obj: any, ruta: string) => ruta.split('.').reduce((o, k) => o?.[k], obj);

export function extraerValores(status: any): Valor[] {
  const out: Valor[] = [];
  const add = (origen: any, campos: Campo[], prefijo: string, sufijo: string) => {
    for (const [ruta, label, formato] of campos) {
      const texto = formato(leer(origen, ruta));
      if (texto !== null) out.push({ key: `${prefijo}${ruta}`, label: `${label}${sufijo}`, texto });
    }
  };

  const claves = Object.keys(status || {}).sort();
  for (const clave of claves) {
    const [tipo, canal] = clave.split(':');
    if (canal !== undefined && COMPONENTES[tipo]) {
      const canales = claves.filter((k) => k.startsWith(`${tipo}:`));
      const sufijo = canales.length > 1 ? ` (${canales.indexOf(clave) + 1})` : '';
      add(status[clave], COMPONENTES[tipo], `${clave}.`, sufijo);
    } else if (LISTAS_GEN1[clave] && Array.isArray(status[clave])) {
      status[clave].forEach((item: any, i: number) =>
        add(item, LISTAS_GEN1[clave], `${clave}.${i}.`, status[clave].length > 1 ? ` (${i + 1})` : ''));
    }
  }
  add(status, RAIZ_GEN1, '', '');
  return out;
}