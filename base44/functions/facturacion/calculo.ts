/** Cálculo de importes, huella y fechas de las facturas de venta. */

export const redondear = (n: any) => {
  const v = Number(n) || 0;
  return (Math.sign(v) * Math.round((Math.abs(v) + 1e-9) * 100)) / 100 || 0;
};

export const IVA_GENERAL = [21, 10, 4].map((porcentaje) => ({ nombre: 'IVA', porcentaje }));

export const mismoImpuesto = (a: any, b: any) =>
  a.nombre.toUpperCase() === b.nombre.toUpperCase() && Number(a.porcentaje) === Number(b.porcentaje);

/** Si todas las líneas llevan un IVA general, un impuesto de la empresa o uno de los `otros` admitidos. */
export function impuestosValidos(lineas: any[], empresa: any, otros: any[] = []) {
  const admitidos = [...IVA_GENERAL, ...(empresa?.impuestos || []), ...otros];
  return lineas.every((l) => admitidos.some((i) => mismoImpuesto(i, { nombre: l.impuesto, porcentaje: l.iva })));
}

/** Líneas normalizadas y totales con el impuesto desglosado por nombre y tipo. */
export function calcular(lineasEntrada: any[], regimen: string, ivaDefecto = 21, impuestoDefecto = 'IVA') {
  const general = regimen === 'general';
  const lineas = (Array.isArray(lineasEntrada) ? lineasEntrada : [])
    .filter((l) => String(l?.concepto || '').trim())
    .map((l) => {
      const cantidad = Number(l.cantidad) || 0;
      const precio_unitario = Number(l.precio_unitario) || 0;
      const descuento = Number(l.descuento) || 0;
      return {
        codigo: String(l.codigo || ''),
        concepto: String(l.concepto).trim(),
        unidad: String(l.unidad || 'ud'),
        cantidad,
        precio_unitario,
        descuento,
        impuesto: String((general && (l.impuesto || (l.iva == null && impuestoDefecto))) || 'IVA'),
        iva: general ? Number(l.iva ?? ivaDefecto) || 0 : 0,
        total: redondear(cantidad * precio_unitario * (1 - descuento / 100)),
      };
    });

  const grupos = new Map<string, { impuesto: string; tipo: number; base: number }>();
  for (const l of lineas) {
    const clave = `${l.impuesto}|${l.iva}`;
    const g = grupos.get(clave) || { impuesto: l.impuesto, tipo: l.iva, base: 0 };
    g.base = redondear(g.base + l.total);
    grupos.set(clave, g);
  }
  const desglose_iva = [...grupos.values()]
    .sort((a, b) => b.tipo - a.tipo)
    .map((g) => ({ ...g, cuota: redondear((g.base * g.tipo) / 100) }));

  const subtotal = redondear(desglose_iva.reduce((s, d) => s + d.base, 0));
  const cuota_iva = redondear(desglose_iva.reduce((s, d) => s + d.cuota, 0));
  return { lineas, desglose_iva, subtotal, cuota_iva, total: redondear(subtotal + cuota_iva), iva: desglose_iva[0]?.tipo ?? 0 };
}

export const normalizarNif = (v: any) => String(v || '').toUpperCase().replace(/[^A-Z0-9]/g, '');

/** Dígitos de control del IBAN (módulo 97). */
export function ibanValido(iban: string) {
  if (!/^[A-Z]{2}\d{2}[A-Z0-9]{11,30}$/.test(iban)) return false;
  const cifras = (iban.slice(4) + iban.slice(0, 4)).replace(/[A-Z]/g, (l) => String(l.charCodeAt(0) - 55));
  let resto = 0;
  for (const c of cifras) resto = (resto * 10 + Number(c)) % 97;
  return resto === 1;
}

/** Huella SHA-256 de un registro de alta, con el formato publicado por la AEAT. */
export async function calcularHuella(r: {
  nif: string; numero: string; fecha: string; tipo: string; cuota: number; total: number; anterior: string; momento: string;
}) {
  const cadena = [
    `IDEmisorFactura=${r.nif}`,
    `NumSerieFactura=${r.numero}`,
    `FechaExpedicionFactura=${r.fecha.split('-').reverse().join('-')}`,
    `TipoFactura=${r.tipo}`,
    `CuotaTotal=${r.cuota.toFixed(2)}`,
    `ImporteTotal=${r.total.toFixed(2)}`,
    `Huella=${r.anterior}`,
    `FechaHoraHusoGenRegistro=${r.momento}`,
  ].join('&');
  const bytes = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(cadena)));
  return [...bytes].map((b) => b.toString(16).padStart(2, '0')).join('').toUpperCase();
}

/** Momento actual en hora peninsular, con huso: 2026-12-27T16:30:00+01:00 */
export function ahoraMadrid(d = new Date()) {
  const p: Record<string, string> = {};
  for (const { type, value } of new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Europe/Madrid', hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', second: '2-digit',
  }).formatToParts(d)) p[type] = value;
  const local = Date.UTC(+p.year, +p.month - 1, +p.day, +p.hour, +p.minute, +p.second);
  const horas = Math.round((local - d.getTime()) / 3600000);
  return `${p.year}-${p.month}-${p.day}T${p.hour}:${p.minute}:${p.second}+${String(horas).padStart(2, '0')}:00`;
}