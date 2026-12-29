// Numeración de los documentos: PREFIJO-AÑO-NÚMERO o PREFIJO/AÑO/NÚMERO.
// El servidor usa las mismas reglas en base44/shared/numeracion.ts.
const PREFIJOS = { presupuesto: 'PRES', parte: 'PART', albaran: 'ALB', pedido: 'PED', compra: 'FAC' };

/** Documentos con prefijo propio, en el orden en que se configuran. */
export const DOCUMENTOS_NUMERADOS = {
  factura: 'Facturas de venta',
  rectificativa: 'Facturas rectificativas',
  presupuesto: 'Presupuestos',
  albaran: 'Albaranes',
  parte: 'Partes de trabajo',
  pedido: 'Pedidos',
  compra: 'Facturas de proveedor',
};

export function formatoNumero(tipo, prefijo, separador, secuencia) {
  const largo = tipo === 'albaran' || tipo === 'parte' ? 4 : 3;
  return [prefijo, new Date().getFullYear(), String(secuencia).padStart(largo, '0')].join(separador);
}

/** Siguiente número libre del año. Sigue la cuenta aunque se haya cambiado el separador. */
export function siguienteNumero(tipo, lista, empresa) {
  if (tipo === 'factura') return ''; // el número se asigna al emitirla
  const prefijo = empresa?.numeracion?.[tipo] || PREFIJOS[tipo];
  const separador = empresa?.numeracion?.separador === '/' ? '/' : '-';
  const patron = new RegExp(`^${prefijo}[-/]${new Date().getFullYear()}[-/](\\d+)`);
  const max = (lista || []).reduce((m, d) => Math.max(m, Number(patron.exec(d?.numero || '')?.[1]) || 0), 0);
  return formatoNumero(tipo, prefijo, separador, max + 1);
}

/** Número apto para el nombre de un archivo. */
export const numeroArchivo = (numero) => (numero || 'borrador').replace(/[\s/]+/g, '-');