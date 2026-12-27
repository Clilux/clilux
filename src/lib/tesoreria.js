// ── Dinero en el banco y previsión ───────────────────────────────────
import { aDevolver, hoy, round2, saldoCompra, saldoFactura } from '@/lib/finanzas';

export const HORIZONTES = {
  mes: 'Este mes',
  mes_sig: 'Mes que viene',
  trimestre: 'Este trimestre',
  trimestre_sig: 'Trimestre que viene',
  anio: 'Este año',
  anio_sig: 'Año que viene',
};

const ultimoDia = (anio, mes) => new Date(Date.UTC(anio, mes, 0)).toISOString().slice(0, 10);

/** Último día del plazo elegido. */
export function finHorizonte(horizonte) {
  const [a, m] = hoy().split('-').map(Number);
  const finTrimestre = Math.ceil(m / 3) * 3;
  return {
    mes: ultimoDia(a, m),
    mes_sig: ultimoDia(a, m + 1),
    trimestre: ultimoDia(a, finTrimestre),
    trimestre_sig: ultimoDia(a, finTrimestre + 3),
    anio: ultimoDia(a, 12),
    anio_sig: ultimoDia(a + 1, 12),
  }[horizonte];
}

const sumaMes = (mes, n) => {
  const [a, m] = mes.split('-').map(Number);
  return new Date(Date.UTC(a, m - 1 + n, 1)).toISOString().slice(0, 7);
};
const suma = (lista, fn) => round2(lista.reduce((s, x) => s + (Number(fn(x)) || 0), 0));
// El efectivo no pasa por el banco.
const pagosBanco = (docs) => docs.flatMap(d => d.pagos || []).filter(p => p.fecha && String(p.metodo || '').toLowerCase() !== 'efectivo');
export const facturasVivas = (erp) => erp.facturas.filter(f => !['borrador', 'anulada'].includes(f.status));

/** Saldo de hoy: el último anotado más los cobros y pagos registrados después. */
export function saldoHoy(banco, erp) {
  const despues = (docs) => suma(pagosBanco(docs).filter(p => p.fecha > banco.fecha && p.fecha <= hoy()), p => p.importe);
  const anotado = suma(banco.cuentas || [], c => c.saldo);
  const cobrado = despues(facturasVivas(erp));
  const pagado = despues([...erp.compras, ...erp.gastos]);
  return { anotado, cobrado, pagado, disponible: round2(anotado + cobrado - pagado) };
}

/**
 * Cobros y pagos previstos desde hoy hasta la fecha indicada. Lo vencido y lo
 * que no tiene fecha también cuenta: sigue pendiente.
 */
export function vistaHasta(erp, hasta) {
  const lista = (docs, campo, importe, nombre) => docs
    .map(d => ({ id: d.id, fecha: String(d[campo] || '').slice(0, 10), importe: importe(d), nombre: nombre(d) }))
    .filter(d => d.importe > 0 && d.fecha <= hasta)
    .sort((a, b) => a.fecha.localeCompare(b.fecha));
  const texto = (...partes) => partes.filter(Boolean).join(' · ');
  const facturas = facturasVivas(erp);
  const cobros = lista(facturas.filter(f => f.estado_cobro !== 'impagada'), 'fecha_cobro', saldoFactura, f => texto(f.numero, f.cliente_nombre));
  const pagos = [
    ...lista(facturas, '', aDevolver, f => texto('Devolución', f.numero, f.cliente_nombre)),
    ...lista([...erp.compras, ...erp.gastos], 'fecha_pago', saldoCompra, c => texto(c.numero || c.concepto, c.proveedor_nombre)),
  ];
  const cobrar = suma(cobros, c => c.importe);
  const pagar = suma(pagos, c => c.importe);
  return { cobros, pagos, cobrar, pagar, resultado: round2(cobrar - pagar) };
}

/** Media mensual de gastos de los tres meses completos anteriores (solo los que tienen gastos). */
export function mediaGastos(gastos) {
  const actual = hoy().slice(0, 7);
  const totales = [1, 2, 3]
    .map(n => suma(gastos.filter(g => String(g.fecha || '').startsWith(sumaMes(actual, -n))), g => g.total))
    .filter(t => t > 0);
  return totales.length ? round2(suma(totales, t => t) / totales.length) : 0;
}

/**
 * Previsión mes a mes hasta la fecha indicada. Lo ya vencido se cuenta en el
 * mes actual; las facturas marcadas como impagadas no se cuentan como cobro.
 */
export function prevision(erp, disponible, fin, conHabituales) {
  const actual = hoy().slice(0, 7);
  const mesDe = (f) => { const m = String(f || '').slice(0, 7); return m > actual ? m : actual; };
  const facturas = facturasVivas(erp);
  const cobrables = facturas.filter(f => f.estado_cobro !== 'impagada');
  const pagables = [...erp.compras, ...erp.gastos];
  const futuros = (docs) => pagosBanco(docs).filter(p => p.fecha > hoy());
  const media = conHabituales ? mediaGastos(erp.gastos) : 0;

  const filas = [];
  let saldo = disponible;
  for (let mes = actual; mes <= fin.slice(0, 7); mes = sumaMes(mes, 1)) {
    const entradas = round2(suma(cobrables.filter(f => mesDe(f.fecha_cobro) === mes), saldoFactura)
      + suma(futuros(facturas).filter(p => mesDe(p.fecha) === mes), p => p.importe));
    const salidas = round2(suma(pagables.filter(c => mesDe(c.fecha_pago) === mes), saldoCompra)
      + suma(futuros(pagables).filter(p => mesDe(p.fecha) === mes), p => p.importe)
      + (mes === actual ? suma(facturas, aDevolver) : 0));
    // Solo la parte de los gastos habituales que aún no está registrada ese mes.
    const registrados = suma(erp.gastos.filter(g => String(g.fecha || '').startsWith(mes)), g => g.total);
    const habituales = round2(Math.max(0, media - registrados));
    saldo = round2(saldo + entradas - salidas - habituales);
    filas.push({ mes, entradas, salidas, habituales, saldo });
  }

  return {
    filas,
    entradas: suma(filas, f => f.entradas),
    salidas: suma(filas, f => f.salidas),
    habituales: suma(filas, f => f.habituales),
    vencido: suma(cobrables.filter(f => f.fecha_cobro && f.fecha_cobro < hoy()), saldoFactura),
    final: saldo,
    enNegativo: filas.find(f => f.saldo < 0) || null,
  };
}