// ── Partes de trabajo ────────────────────────────────────────────────
// El parte es el documento interno que crea el técnico al terminar un
// trabajo. Nunca se envía al cliente: cuando está cerrado se convierte en
// albarán, que es el documento que sí se entrega y firma el cliente.
// Partes y albaranes comparten la misma entidad (AlbaranTrabajo) y se
// distinguen por el campo tipo_documento.

const hoy = () => new Date().toISOString().slice(0, 10);
const round2 = (n) => Math.round((Number(n) || 0) * 100) / 100;

export const esParte = (doc) => doc?.tipo_documento === 'parte';

export const ESTADOS_PARTE = {
  borrador: { label: 'Borrador', color: 'bg-slate-100 text-slate-600' },
  convertido: { label: 'Convertido', color: 'bg-emerald-100 text-emerald-700' },
};

const siguiente = (prefix, lista = [], largo = 4) => {
  const year = new Date().getFullYear();
  const head = `${prefix}-${year}-`;
  const max = (lista || []).reduce((m, d) => {
    const n = (d?.numero || '').startsWith(head) ? parseInt(d.numero.slice(head.length), 10) || 0 : 0;
    return Math.max(m, n);
  }, 0);
  return `${head}${String(max + 1).padStart(largo, '0')}`;
};

export const numeroParte = (partes = []) => siguiente('PART', partes);

export const numeroAlbaran = (albaranes = []) => siguiente('ALB', albaranes);

/** Líneas del parte con el subtotal recalculado. */
export function lineasConSubtotal(parte) {
  return (parte?.lineas || []).map(l => ({
    ...l,
    subtotal: round2((Number(l.cantidad) || 0) * (Number(l.precio_unitario) || 0) * (1 - (Number(l.descuento) || 0) / 100)),
  }));
}

/**
 * Payload del albarán que se genera desde un parte: mismas líneas, cliente y
 * obra, con la trazabilidad del parte de origen. El parte queda como
 * documento interno y el albarán pasa a ser el documento del cliente.
 */
export function payloadAlbaranDesdeParte(parte, numero) {
  const lineas = lineasConSubtotal(parte);
  const etiqueta = `parte de trabajo ${parte?.numero || ''}`.trim();
  return {
    numero,
    tipo_documento: 'albaran',
    fecha: hoy(),
    titulo: parte?.titulo || `Trabajos del ${etiqueta}`,
    client_id: parte?.client_id || '',
    client_name: parte?.client_name || '',
    client_email: parte?.client_email || '',
    client_source: parte?.client_source || 'local',
    stel_client_id: parte?.stel_client_id || null,
    obra_id: parte?.obra_id || null,
    obra_nombre: parte?.obra_nombre || '',
    capitulo: parte?.capitulo || '',
    lineas,
    base_imponible: Number(parte?.base_imponible) || 0,
    descuento_total: Number(parte?.descuento_total) || 0,
    total: Number(parte?.total) || 0,
    estado: 'borrador',
    notas: [`Generado desde el ${etiqueta}`, parte?.notas].filter(Boolean).join('\n'),
    tecnico_nombre: parte?.tecnico_nombre || '',
    tecnico_email: parte?.tecnico_email || '',
    incident_id: parte?.incident_id || null,
    parte_id: parte?.id || null,
    origen_tipo: 'parte',
    origen_id: parte?.id || null,
    origen_numero: parte?.numero || '',
  };
}