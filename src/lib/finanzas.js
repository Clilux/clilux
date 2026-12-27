// ── Cobros, pagos y balances del ERP ─────────────────────────────────
// Un único sitio para calcular qué está facturado, qué se ha cobrado y qué
// falta por cobrar (ventas) y lo mismo con los pagos a proveedores (compras).

export const round2 = (n) => Math.round((Number(n) || 0) * 100) / 100;

export const hoy = () => new Date().toISOString().slice(0, 10);

/** Tipos de gasto (los materiales van en Compras), con su IVA habitual. */
export const GASTOS = {
  nominas: { label: 'Nóminas', iva: 0, color: 'bg-violet-100 text-violet-700' },
  seguros: { label: 'Seguros', iva: 0, color: 'bg-emerald-100 text-emerald-700' },
  comidas: { label: 'Comidas', iva: 10, color: 'bg-orange-100 text-orange-700' },
  luz: { label: 'Luz', iva: 21, color: 'bg-yellow-100 text-yellow-800' },
  agua: { label: 'Agua', iva: 10, color: 'bg-sky-100 text-sky-700' },
  gasoil: { label: 'Gasoil', iva: 21, color: 'bg-amber-100 text-amber-700' },
  telefono: { label: 'Teléfono e internet', iva: 21, color: 'bg-blue-100 text-blue-700' },
  alquileres: { label: 'Alquileres', iva: 21, color: 'bg-indigo-100 text-indigo-700' },
  vehiculos: { label: 'Vehículos', iva: 21, color: 'bg-cyan-100 text-cyan-700' },
  impuestos: { label: 'Impuestos y tasas', iva: 0, color: 'bg-red-100 text-red-700' },
  servicios: { label: 'Gestoría y servicios', iva: 21, color: 'bg-pink-100 text-pink-700' },
  otros: { label: 'Otros', iva: 21, color: 'bg-slate-100 text-slate-600' },
};

/** Estados de cobro de una factura de venta. */
export const ESTADOS_COBRO = {
  borrador: { label: 'Borrador', color: 'bg-slate-100 text-slate-700' },
  pendiente: { label: 'Pendiente de cobro', color: 'bg-amber-100 text-amber-700' },
  parcial: { label: 'Parcialmente cobrado', color: 'bg-blue-100 text-blue-700' },
  aplazado: { label: 'Pago aplazado', color: 'bg-violet-100 text-violet-700' },
  cobrada: { label: 'Cobrada', color: 'bg-emerald-100 text-emerald-700' },
  impagada: { label: 'Impagada', color: 'bg-red-100 text-red-700' },
  abonada: { label: 'Abonada', color: 'bg-slate-200 text-slate-700' },
  rectificativa: { label: 'Rectificativa', color: 'bg-violet-100 text-violet-700' },
  anulada: { label: 'Anulada', color: 'bg-slate-100 text-slate-600' },
};

export const METODOS_PAGO = ['Transferencia', 'Efectivo', 'Tarjeta', 'Confirming', 'Pagaré', 'Cheque', 'Domiciliación'];

export const sumaPagos = (pagos = []) => round2((pagos || []).reduce((s, p) => s + (Number(p.importe) || 0), 0));

/** Importe cobrado/pagado de un documento (pagos guardados o importe acumulado). */
export const pagadoDe = (doc) => {
  // Facturas de venta: el importe cobrado lo lleva la facturación.
  if (doc?.orden_registro || doc?.status === 'borrador') return round2(doc.importe_cobrado);
  const pagos = Array.isArray(doc?.pagos) ? doc.pagos : [];
  if (pagos.length) return sumaPagos(pagos);
  // Documentos antiguos marcados como pagados a mano, sin detalle de pagos.
  if (doc?.status === 'pagada' || doc?.estado === 'pagada' || doc?.estado_cobro === 'cobrada') {
    return round2(doc?.total);
  }
  return round2(doc?.importe_cobrado ?? doc?.importe_pagado ?? 0);
};

/** Importe de la factura una vez restados sus abonos. */
export const netoFactura = (f) => round2((Number(f?.total) || 0) + (Number(f?.importe_rectificado) || 0));
const sinCobro = (f) => f?.status === 'borrador' || f?.tipo === 'rectificativa';
export const saldoFactura = (f) => (sinCobro(f) ? 0 : round2(Math.max(0, netoFactura(f) - pagadoDe(f))));
/** Dinero cobrado de más tras un abono, pendiente de devolver al cliente. */
export const aDevolver = (f) => (sinCobro(f) ? 0 : round2(Math.max(0, pagadoDe(f) - netoFactura(f))));
export const saldoCompra = (c) => round2(Math.max(0, (Number(c?.total) || 0) - pagadoDe(c)));

/**
 * Estado real de cobro: los pagos mandan. Un pago aplazado (confirming o
 * pagaré) o un impago se marcan a mano y se respetan.
 */
export function estadoCobroFactura(f) {
  if (f?.status === 'anulada') return 'anulada';
  if (f?.status === 'borrador') return 'borrador';
  if (f?.tipo === 'rectificativa') return 'rectificativa';
  const total = Number(f?.total) || 0;
  if (total > 0 && netoFactura(f) <= 0) return 'abonada';
  if (total > 0 && saldoFactura(f) <= 0) return 'cobrada';
  if (f?.estado_cobro === 'impagada') return 'impagada';
  if (f?.estado_cobro === 'aplazado') return 'aplazado';
  if (pagadoDe(f) > 0) return 'parcial';
  return 'pendiente';
}

export function estadoCompra(c) {
  const total = Number(c?.total) || 0;
  if (total > 0 && saldoCompra(c) <= 0) return 'pagada';
  if (c?.estado === 'impagada') return 'impagada';
  if (pagadoDe(c) > 0) return 'parcial';
  return 'pendiente';
}

const dias = (desde) => {
  if (!desde) return 0;
  const d = new Date(`${String(desde).slice(0, 10)}T12:00:00`).getTime();
  if (Number.isNaN(d)) return 0;
  return Math.floor((Date.now() - d) / 86400000);
};

/** Una factura está vencida cuando pasa su fecha de cobro y aún queda saldo. */
export const diasVencidaFactura = (f) =>
  saldoFactura(f) > 0 && f?.fecha_cobro ? Math.max(0, dias(f.fecha_cobro)) : 0;
export const vencidaFactura = (f) => diasVencidaFactura(f) > 0;

/** Una compra está vencida cuando pasa su fecha de pago y aún queda saldo. */
export const diasVencidaCompra = (c) =>
  saldoCompra(c) > 0 && c?.fecha_pago ? Math.max(0, dias(c.fecha_pago)) : 0;
export const vencidaCompra = (c) => diasVencidaCompra(c) > 0;

/** Resumen de ventas: facturado, cobrado, pendiente y vencido. */
export function resumenVentas(facturas = []) {
  const activas = (facturas || []).filter(f => f.status !== 'anulada' && f.status !== 'borrador');
  const facturado = round2(activas.reduce((s, f) => s + (Number(f.total) || 0), 0));
  const cobrado = round2(activas.reduce((s, f) => s + pagadoDe(f), 0));
  const pendiente = round2(activas.reduce((s, f) => s + saldoFactura(f), 0));
  const vencido = round2(activas.filter(vencidaFactura).reduce((s, f) => s + saldoFactura(f), 0));
  return { facturado, cobrado, pendiente, vencido, count: activas.length };
}

/** Resumen de compras: gasto, pagado, pendiente y vencido. */
export function resumenCompras(compras = []) {
  const total = round2((compras || []).reduce((s, c) => s + (Number(c.total) || 0), 0));
  const pagado = round2((compras || []).reduce((s, c) => s + pagadoDe(c), 0));
  const pendiente = round2((compras || []).reduce((s, c) => s + saldoCompra(c), 0));
  const vencido = round2((compras || []).filter(vencidaCompra).reduce((s, c) => s + saldoCompra(c), 0));
  return { total, pagado, pendiente, vencido, count: (compras || []).length };
}

/** Salidas de dinero por tipo: los materiales (compras) y cada tipo de gasto. */
export function gastoPorTipo(compras = [], gastos = []) {
  const mapa = {};
  const sumar = (tipo, label, doc) => {
    if (!mapa[tipo]) mapa[tipo] = { tipo, label, total: 0, count: 0 };
    mapa[tipo].total = round2(mapa[tipo].total + (Number(doc.total) || 0));
    mapa[tipo].count += 1;
  };
  compras.forEach(c => sumar('materiales', 'Materiales', c));
  gastos.forEach(g => sumar(g.categoria, GASTOS[g.categoria]?.label || 'Otros', g));
  return Object.values(mapa).sort((a, b) => b.total - a.total);
}

/** Filtrar documentos por periodo (meses hacia atrás; 0 = todo). */
export function enPeriodo(lista = [], meses = 0, campo = 'fecha') {
  if (!meses) return lista;
  const limite = new Date();
  limite.setMonth(limite.getMonth() - meses);
  const desde = limite.toISOString().slice(0, 10);
  return (lista || []).filter(d => (d?.[campo] || '') >= desde);
}

/** Fecha de vencimiento por defecto: emisión + días de pago. */
export function fechaVencimiento(fecha, diasPago = 30) {
  const base = new Date(`${fecha || hoy()}T12:00:00`);
  base.setDate(base.getDate() + (Number(diasPago) || 0));
  return base.toISOString().slice(0, 10);
}