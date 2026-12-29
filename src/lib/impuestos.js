/** Tipos generales de IVA. Los demás impuestos se añaden en la configuración del ERP. */
export const IVA_GENERAL = [21, 10, 4].map(porcentaje => ({ nombre: 'IVA', porcentaje }));

/** Impuestos que se pueden elegir en los documentos de la empresa. */
export const impuestosDe = (empresa) => [...IVA_GENERAL, ...(empresa?.impuestos || [])];

export const claveImpuesto = (nombre, porcentaje) => `${nombre || 'IVA'}|${Number(porcentaje) || 0}`;

export function leerClave(clave) {
  const [impuesto, iva] = clave.split('|');
  return { impuesto, iva: Number(iva) };
}

/** "IVA 21 %", "IGIC 7 %"... */
export const etiquetaImpuesto = (nombre, porcentaje) =>
  `${nombre || 'IVA'} ${String(Number(porcentaje) || 0).replace('.', ',')} %`;

/** Opciones [clave, etiqueta]; el valor actual siempre está, aunque ya no se use en la empresa. */
export function opcionesImpuesto(impuestos, nombre, porcentaje) {
  const opciones = impuestos.map(i => [claveImpuesto(i.nombre, i.porcentaje), etiquetaImpuesto(i.nombre, i.porcentaje)]);
  const actual = claveImpuesto(nombre, porcentaje);
  return opciones.some(([k]) => k === actual) ? opciones : [...opciones, [actual, etiquetaImpuesto(nombre, porcentaje)]];
}