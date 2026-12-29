import { normalizarNif, redondear } from './calculo.ts';

/** Gastos que no llevan factura: no van al libro de facturas recibidas. */
const SIN_FACTURA = ['nominas', 'impuestos'];
const UMBRAL_347 = 3005.06;

async function todos(entidad: any, query: any) {
  const items: any[] = [];
  let cursor: string | undefined;
  do {
    const pagina: any = await entidad.filter(query, { sort: 'fecha', limit: 500, ...(cursor ? { cursor } : {}) });
    items.push(...pagina.items);
    cursor = pagina.has_more ? pagina.next_cursor : undefined;
  } while (cursor);
  return items;
}

const trimestreDe = (fecha: string) => Math.ceil(Number(fecha.slice(5, 7)) / 3);

/**
 * Libros de IVA, resumen para el 303 y operaciones con terceros (347) de un ejercicio.
 * periodo: 'T1'..'T4' = trimestre, 'M01'..'M12' = mes; otro valor = todo el año.
 */
export async function libros(sr: any, companyId: string, ejercicio: number, periodo: string) {
  const query = { company_id: companyId, fecha: { $gte: `${ejercicio}-01-01`, $lte: `${ejercicio}-12-31` } };
  const [facturas, compras, gastos, proveedores] = await Promise.all([
    todos(sr.Factura, { ...query, status: { $ne: 'borrador' } }),
    todos(sr.Compra, query),
    todos(sr.Gasto, query),
    sr.Proveedor.filter({ company_id: companyId }, 'nombre', 2000),
  ]);
  const nifProveedor = new Map(proveedores.map((p: any) => [p.id, p.cif]));

  const emitidas = facturas.flatMap((f) => (f.desglose_iva || []).map((d: any) => ({
    id: f.id, fecha: f.fecha, numero: f.numero, tipo_factura: f.tipo_fiscal, rectifica: f.rectifica_numero || '',
    nombre: f.cliente_fiscal?.nombre || f.cliente_nombre, nif: f.cliente_fiscal?.nif || '', regimen: f.regimen,
    base: d.base, impuesto: d.impuesto || 'IVA', tipo: d.tipo, cuota: d.cuota, total: redondear(d.base + d.cuota),
  })));

  const recibida = (d: any, origen: string, nif: string, numero: string, deducible: boolean) => {
    const total = redondear(d.total);
    const base = redondear(d.subtotal ?? total);
    return {
      id: d.id, fecha: d.fecha, numero, nombre: d.proveedor_nombre || '', nif, origen, deducible,
      base, impuesto: d.impuesto || 'IVA', tipo: Number(d.iva) || 0, cuota: redondear(total - base), total,
      falta: [!numero && 'nº de factura', !nif && 'NIF', !d.proveedor_nombre && 'proveedor'].filter(Boolean).join(', '),
    };
  };
  const recibidas = [
    ...compras.map((c) => recibida(c, 'Material', normalizarNif(nifProveedor.get(c.proveedor_id)), c.num_factura || '', true)),
    ...gastos.filter((g) => !SIN_FACTURA.includes(g.categoria))
      .map((g) => recibida(g, 'Gasto', normalizarNif(g.proveedor_cif), g.num_factura || '', g.iva_deducible !== false)),
  ].sort((a, b) => a.fecha.localeCompare(b.fecha));

  // ── Operaciones con terceros: siempre del año completo ────────────
  const agrupar = (filas: any[]) => {
    const mapa = new Map<string, any>();
    for (const r of filas) {
      const clave = r.nif || r.nombre;
      const t = mapa.get(clave) || { nif: r.nif, nombre: r.nombre, trimestres: [0, 0, 0, 0], total: 0 };
      t.trimestres[trimestreDe(r.fecha) - 1] = redondear(t.trimestres[trimestreDe(r.fecha) - 1] + r.total);
      t.total = redondear(t.total + r.total);
      mapa.set(clave, t);
    }
    return [...mapa.values()].filter((t) => Math.abs(t.total) > UMBRAL_347).sort((a, b) => b.total - a.total);
  };

  const enPeriodo = (r: any) =>
    /^T[1-4]$/.test(periodo) ? trimestreDe(r.fecha) === Number(periodo[1])
      : /^M\d{2}$/.test(periodo) ? r.fecha.slice(5, 7) === periodo.slice(1) : true;
  const em = emitidas.filter(enPeriodo);
  const re = recibidas.filter(enPeriodo);

  const suma = (filas: any[], campo: string) => redondear(filas.reduce((s, r) => s + r[campo], 0));
  const generales = em.filter((r) => r.regimen === 'general' && r.impuesto === 'IVA');
  const porTipo = [...new Set(generales.map((r) => r.tipo))].sort((a, b) => b - a).map((tipo) => {
    const filas = generales.filter((r) => r.tipo === tipo);
    return { tipo, base: suma(filas, 'base'), cuota: suma(filas, 'cuota') };
  });
  // Otros impuestos (IGIC, IPSI...): se informan aparte porque no van en el 303.
  const otros = [...new Set([...em, ...re].map((r) => r.impuesto))].filter((i) => i !== 'IVA').map((impuesto) => {
    const ventas = em.filter((r) => r.impuesto === impuesto);
    const compras = re.filter((r) => r.impuesto === impuesto);
    return {
      impuesto,
      base_ventas: suma(ventas, 'base'), cuota_ventas: suma(ventas, 'cuota'),
      base_compras: suma(compras, 'base'), cuota_compras: suma(compras, 'cuota'),
    };
  });
  const deducibles = re.filter((r) => r.deducible && r.cuota && r.impuesto === 'IVA');
  const repercutido = suma(generales, 'cuota');
  const soportado = suma(deducibles, 'cuota');

  return {
    emitidas: em,
    recibidas: re,
    resumen: {
      por_tipo: porTipo,
      otros,
      repercutido,
      isp: suma(em.filter((r) => r.regimen === 'isp'), 'base'),
      exenta: suma(em.filter((r) => r.regimen === 'exenta'), 'base'),
      base_soportada: suma(deducibles, 'base'),
      soportado,
      resultado: redondear(repercutido - soportado),
    },
    terceros: { clientes: agrupar(emitidas), proveedores: agrupar(recibidas) },
  };
}