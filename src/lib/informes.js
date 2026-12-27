// ── Cálculos de los informes: balance, resultados y flujo de caja ────
import { GASTOS, hoy, pagadoDe, resumenCompras, resumenVentas, round2 } from '@/lib/finanzas';
import { PARTES, filtrarPeriodo } from '@/lib/periodo';
import { facturasVivas } from '@/lib/tesoreria';

const suma = (lista, fn) => round2(lista.reduce((s, x) => s + (Number(fn(x)) || 0), 0));
const mesCorto = (mm) => PARTES[`M${mm}`].slice(0, 3);
const enTramo = (lista, clave) => lista.filter(d => String(d.fecha || '').startsWith(clave));

/** Tramos de la gráfica: los meses del periodo o, sin periodo, cada año. */
export function tramosDe(periodo, registros) {
  if (periodo.anio === 'todos') {
    const anios = registros.map(r => String(r.fecha || '').slice(0, 4)).filter(a => /^\d{4}$/.test(a));
    return [...new Set(anios)].sort().map(a => ({ clave: a, label: a }));
  }
  const meses = Array.from({ length: 12 }, (_, i) => ({ fecha: `${periodo.anio}-${String(i + 1).padStart(2, '0')}` }));
  return filtrarPeriodo(meses, periodo).map(m => ({ clave: m.fecha, label: mesCorto(m.fecha.slice(5)) }));
}

/** Balance: facturado frente a compras y gastos, y lo cobrado menos lo pagado. */
export function serieBalance(tramos, facturas, salidas) {
  return tramos.map(({ clave, label }) => {
    const v = resumenVentas(enTramo(facturas, clave));
    const s = resumenCompras(enTramo(salidas, clave));
    return { label, facturado: v.facturado, gastado: s.total, neto: round2(v.cobrado - s.pagado) };
  });
}

/** Previsión por meses. Lo vencido y lo que no tiene fecha va en su propio tramo. */
export function seriePrevision({ cobros, pagos }) {
  const tramo = (d) => (d.fecha >= hoy() ? d.fecha.slice(0, 7) : '');
  let acumulado = 0;
  return [...new Set([...cobros, ...pagos].map(tramo))].sort().map(clave => {
    const cobrar = suma(cobros.filter(d => tramo(d) === clave), d => d.importe);
    const pagar = suma(pagos.filter(d => tramo(d) === clave), d => d.importe);
    acumulado = round2(acumulado + cobrar - pagar);
    return { label: clave ? `${mesCorto(clave.slice(5))} ${clave.slice(2, 4)}` : 'Atrasado', cobrar, pagar, acumulado };
  });
}

/** Importe sin IVA. */
const base = (d) => d.subtotal ?? (Number(d.total) || 0) / (1 + (Number(d.iva) || 0) / 100);
/** El IVA que no se puede deducir también es un coste. */
const coste = (d) => (d.iva_deducible === false ? d.total : base(d));

/** Estado de resultados, sin IVA y por fecha de factura. */
export function resultados(facturas, compras, gastos) {
  const ingresos = suma(facturasVivas({ facturas }), base);
  const proveedores = suma(compras, coste);
  const tipos = Object.entries(GASTOS)
    .map(([tipo, { label }]) => ({
      tipo, label, total: suma(gastos.filter(g => (GASTOS[g.categoria] ? g.categoria : 'otros') === tipo), coste),
    }))
    .filter(t => t.total !== 0)
    .sort((a, b) => b.total - a.total);
  const totalGastos = suma(tipos, t => t.total);
  const margen = round2(ingresos - proveedores);
  return { ingresos, proveedores, margen, tipos, totalGastos, resultado: round2(margen - totalGastos) };
}

export function serieResultados(tramos, facturas, compras, gastos) {
  return tramos.map(({ clave, label }) => {
    const r = resultados(enTramo(facturas, clave), enTramo(compras, clave), enTramo(gastos, clave));
    return { label, ingresos: r.ingresos, costes: round2(r.proveedores + r.totalGastos), resultado: r.resultado };
  });
}

/** Dinero que ya ha entrado y salido, por la fecha de cada cobro y pago. */
export function movimientosCaja(erp) {
  const facturas = facturasVivas(erp);
  const conFecha = (docs) => docs.flatMap(d => d.pagos || []).filter(p => p.fecha);
  const deDocs = (docs, tipo) => conFecha(docs).filter(p => p.fecha <= hoy()).map(p => ({ tipo, fecha: p.fecha, importe: Number(p.importe) || 0 }));
  const sinFecha = (docs) => round2(suma(docs, pagadoDe) - suma(conFecha(docs), p => p.importe));
  return {
    movimientos: [...deDocs(facturas, 'cobros'), ...deDocs(erp.compras, 'proveedores'), ...deDocs(erp.gastos, 'gastos')],
    sinFecha: { cobrado: sinFecha(facturas), pagado: sinFecha([...erp.compras, ...erp.gastos]) },
  };
}

export function serieCaja(tramos, movimientos) {
  let acumulado = 0;
  return tramos.map(({ clave, label }) => {
    const lista = enTramo(movimientos, clave);
    const de = (tipo) => suma(lista.filter(m => m.tipo === tipo), m => m.importe);
    const cobros = de('cobros');
    const proveedores = de('proveedores');
    const gastos = de('gastos');
    const salidas = round2(proveedores + gastos);
    const neto = round2(cobros - salidas);
    acumulado = round2(acumulado + neto);
    return { label, cobros, proveedores, gastos, salidas, neto, acumulado };
  });
}