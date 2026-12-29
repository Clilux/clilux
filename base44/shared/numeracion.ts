/**
 * Numeración de los documentos: PREFIJO-AÑO-NÚMERO o PREFIJO/AÑO/NÚMERO.
 * La pantalla usa las mismas reglas en src/lib/numeracion.js.
 */
export const PREFIJOS: Record<string, string> = { presupuesto: 'PRES', parte: 'PART', albaran: 'ALB', pedido: 'PED', compra: 'FAC' };

/** Prefijos y separador de la empresa, con los de siempre donde no haya elegido otros. */
export function numeracionDe(empresa: any): Record<string, string> {
  const n = empresa?.numeracion || {};
  return {
    separador: n.separador === '/' ? '/' : '-',
    ...Object.fromEntries(Object.entries(PREFIJOS).map(([tipo, p]) => [tipo, n[tipo] || p])),
  };
}

/** Siguiente número libre del año. Sigue la cuenta aunque se haya cambiado el separador. */
export function siguienteNumero(tipo: string, lista: any[], empresa: any) {
  const n = numeracionDe(empresa);
  const anio = new Date().getFullYear();
  const patron = new RegExp(`^${n[tipo]}[-/]${anio}[-/](\\d+)`);
  const max = (lista || []).reduce((m, d) => Math.max(m, Number(patron.exec(d?.numero || '')?.[1]) || 0), 0);
  const largo = tipo === 'albaran' || tipo === 'parte' ? 4 : 3;
  return [n[tipo], anio, String(max + 1).padStart(largo, '0')].join(n.separador);
}