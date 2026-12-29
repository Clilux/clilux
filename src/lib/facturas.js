import { base44 } from '@/api/base44Client';
import { getSessionToken } from '@/lib/passwordHash';
import { round2 } from '@/lib/finanzas';
import { claveImpuesto, leerClave } from '@/lib/impuestos';

/** Tipos de operación según el IVA que llevan. */
export const REGIMENES = {
  general: 'Con IVA',
  isp: 'Inversión del sujeto pasivo (obras)',
  exenta: 'Exenta de IVA',
};

export const FRECUENCIAS = {
  mensual: 'Mes',
  trimestral: 'Trimestre',
  semestral: 'Semestre',
  anual: 'Año',
};

/** Totales de la factura mientras se escribe. El importe definitivo lo fija el servidor. */
export function calcFactura(lineas = [], regimen = 'general') {
  const bases = {};
  lineas.forEach(l => {
    const clave = regimen === 'general' ? claveImpuesto(l.impuesto, l.iva ?? 21) : claveImpuesto('IVA', 0);
    const importe = (Number(l.cantidad) || 0) * (Number(l.precio_unitario) || 0) * (1 - (Number(l.descuento) || 0) / 100);
    bases[clave] = round2((bases[clave] || 0) + round2(importe));
  });
  const desglose = Object.entries(bases)
    .map(([clave, base]) => {
      const { impuesto, iva: tipo } = leerClave(clave);
      return { impuesto, tipo, base, cuota: round2(base * tipo / 100) };
    })
    .sort((a, b) => b.tipo - a.tipo);
  const base = round2(desglose.reduce((s, d) => s + d.base, 0));
  return { desglose, base, total: round2(base + desglose.reduce((s, d) => s + d.cuota, 0)) };
}

/** Llamada a la facturación, con la sesión del trabajador o la del administrador. */
export async function facturacion(action, extra = {}) {
  const technician_email = sessionStorage.getItem('technician_email') || undefined;
  try {
    const res = await base44.functions.invoke('facturacion', {
      action, technician_email, session_token: technician_email ? getSessionToken() : undefined, ...extra,
    });
    return res.data?.data;
  } catch (e) {
    throw new Error(e.response?.data?.error || e.message);
  }
}

export async function descargarFacturaPDF(id) {
  const { nombre, base64 } = await facturacion('pdf', { id });
  descargar(Uint8Array.from(atob(base64), c => c.charCodeAt(0)), nombre, 'application/pdf');
}

/** Archivo Facturae sin firmar, para firmarlo y subirlo a FACe. */
export async function descargarFacturae(id, datos) {
  const { nombre, xml } = await facturacion('facturae', { id, datos });
  descargar(xml, nombre, 'application/xml');
  return nombre;
}

function descargar(contenido, nombre, type) {
  const url = URL.createObjectURL(new Blob([contenido], { type }));
  const a = document.createElement('a');
  a.href = url;
  a.download = nombre;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 10000);
}