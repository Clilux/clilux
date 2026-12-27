/** Cálculo de importes, huella y fechas de las facturas de venta. */

export const redondear = (n: any) => {
  const v = Number(n) || 0;
  return (Math.sign(v) * Math.round((Math.abs(v) + 1e-9) * 100)) / 100 || 0;
};

export const TIPOS_IVA = [21, 10, 4];

/** Líneas normalizadas y totales con el IVA desglosado por tipo. */
export function calcular(lineasEntrada: any[], regimen: string, ivaDefecto = 21) {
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
        iva: general ? Number(l.iva ?? ivaDefecto) || 0 : 0,
        total: redondear(cantidad * precio_unitario * (1 - descuento / 100)),
      };
    });

  const bases = new Map<number, number>();
  for (const l of lineas) bases.set(l.iva, redondear((bases.get(l.iva) || 0) + l.total));
  const desglose_iva = [...bases.entries()]
    .sort((a, b) => b[0] - a[0])
    .map(([tipo, base]) => ({ tipo, base, cuota: redondear((base * tipo) / 100) }));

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