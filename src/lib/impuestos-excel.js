import * as XLSX from 'xlsx';
import { REGIMENES } from '@/lib/facturas';

const fecha = (f) => String(f || '').split('-').reverse().join('/');

/** Excel para la gestoría: libros de IVA, resumen y operaciones con terceros. */
export function exportarLibros(datos, periodo) {
  const { emitidas, recibidas, resumen, terceros } = datos;
  const libro = XLSX.utils.book_new();
  const hoja = (nombre, filas) => {
    const h = XLSX.utils.aoa_to_sheet(filas);
    h['!cols'] = filas[0].map((_, i) => ({ wch: Math.min(45, Math.max(...filas.map(f => String(f[i] ?? '').length)) + 2) }));
    XLSX.utils.book_append_sheet(libro, h, nombre);
  };

  hoja('Emitidas', [
    ['Fecha', 'Número', 'Tipo', 'Rectifica a', 'Cliente', 'NIF', 'Operación', 'Base', 'Impuesto', '%', 'Cuota', 'Total'],
    ...emitidas.map(r => [fecha(r.fecha), r.numero, r.tipo_factura, r.rectifica, r.nombre, r.nif, REGIMENES[r.regimen], r.base, r.impuesto, r.tipo, r.cuota, r.total]),
  ]);
  hoja('Recibidas', [
    ['Fecha', 'Nº factura', 'Proveedor', 'NIF', 'Origen', 'Base', 'Impuesto', '%', 'Cuota', 'Total', 'Deducible', 'Datos que faltan'],
    ...recibidas.map(r => [fecha(r.fecha), r.numero, r.nombre, r.nif, r.origen, r.base, r.impuesto, r.tipo, r.cuota, r.total, r.deducible ? 'Sí' : 'No', r.falta]),
  ]);
  hoja('Resumen IVA', [
    ['Concepto', 'Base', 'Cuota'],
    ...resumen.por_tipo.map(t => [`IVA repercutido ${t.tipo}%`, t.base, t.cuota]),
    ['Inversión del sujeto pasivo', resumen.isp, ''],
    ['Operaciones exentas', resumen.exenta, ''],
    ['IVA soportado deducible', resumen.base_soportada, resumen.soportado],
    ['Diferencia', '', resumen.resultado],
    ...resumen.otros.flatMap(o => [
      [`${o.impuesto} en ventas (fuera del 303)`, o.base_ventas, o.cuota_ventas],
      [`${o.impuesto} en compras y gastos (fuera del 303)`, o.base_compras, o.cuota_compras],
    ]),
  ]);
  hoja('Terceros 347', [
    ['Clase', 'NIF', 'Nombre', '1T', '2T', '3T', '4T', 'Total año'],
    ...terceros.clientes.map(t => ['Cliente', t.nif, t.nombre, ...t.trimestres, t.total]),
    ...terceros.proveedores.map(t => ['Proveedor', t.nif, t.nombre, ...t.trimestres, t.total]),
  ]);
  XLSX.writeFile(libro, `Libros_IVA_${periodo}.xlsx`);
}