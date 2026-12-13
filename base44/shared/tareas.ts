/**
 * Lógica compartida de la pizarra de tareas pendientes:
 * analiza una solicitud (correo o texto pegado) y crea la tarea y su presupuesto.
 */

export const SCHEMA = {
  type: 'object',
  properties: {
    tipo: { type: 'string', enum: ['presupuesto', 'incidencia', 'tarea'] },
    titulo: { type: 'string' },
    resumen: { type: 'string' },
    cliente_nombre: { type: 'string' },
    prioridad: { type: 'string', enum: ['baja', 'media', 'alta'] },
    partidas: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          concepto: { type: 'string' },
          cantidad: { type: 'number' },
          unidad: { type: 'string' }
        },
        required: ['concepto']
      }
    }
  },
  required: ['tipo', 'titulo', 'resumen']
};

export const hoy = () => new Date().toISOString().slice(0, 10);

export const norm = (s) => String(s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim();

export function matchCliente(clientes, nombre) {
  const n = norm(nombre);
  if (!n) return null;
  return clientes.find(c => norm(c.name) === n)
    || clientes.find(c => norm(c.name).includes(n) || n.includes(norm(c.name)))
    || null;
}

export function numeroPresupuesto(presupuestos) {
  const head = `PRES-${new Date().getFullYear()}-`;
  const max = (presupuestos || []).reduce((m, p) => {
    const num = (p.numero || '').startsWith(head) ? parseInt(p.numero.slice(head.length), 10) || 0 : 0;
    return Math.max(m, num);
  }, 0);
  return `${head}${String(max + 1).padStart(3, '0')}`;
}

export function lineasDesde(partidas, titulo) {
  const base = (partidas || []).filter(p => (p.concepto || '').trim()).slice(0, 20);
  const lista = base.length ? base : [{ concepto: titulo, cantidad: 1, unidad: 'ud' }];
  return lista.map(p => ({
    codigo: '',
    concepto: String(p.concepto).slice(0, 200),
    unidad: p.unidad || 'ud',
    cantidad: Number(p.cantidad) || 1,
    precio_unitario: 0,
    descuento: 0,
    total: 0
  }));
}

/** Crea el presupuesto en estudio de una tarea ya guardada y la marca como en estudio. */
export async function crearPresupuesto({ base44, tarea, cliente, user }) {
  const presupuestosPage = await base44.entities.Presupuesto.filter({}, { limit: 300 });
  const presupuesto = await base44.entities.Presupuesto.create({
    numero: numeroPresupuesto(presupuestosPage.items || []),
    titulo: (tarea.titulo || 'Solicitud del cliente').slice(0, 120),
    client_id: cliente.id,
    cliente_nombre: cliente.name,
    fecha: hoy(),
    status: 'borrador',
    lineas: lineasDesde(tarea.partidas, tarea.titulo),
    subtotal: 0,
    iva: 21,
    total: 0,
    observaciones: `Solicitud del cliente${tarea.email_de ? ` (correo de ${tarea.email_de}${tarea.email_asunto ? ` — ${tarea.email_asunto}` : ''})` : ''}:\n\n${tarea.texto_original || tarea.resumen || ''}`,
    origen_tipo: 'tarea_pendiente',
    origen_id: tarea.id,
    created_by_name: user?.full_name || ''
  });

  await base44.entities.TareaPendiente.update(tarea.id, {
    client_id: cliente.id,
    cliente_nombre: cliente.name,
    estado: 'en_estudio',
    presupuesto_id: presupuesto.id,
    presupuesto_numero: presupuesto.numero
  });

  return presupuesto;
}

/** Analiza el texto de una solicitud y crea la tarea (+ presupuesto si reconoce al cliente). */
export async function importarSolicitud({ base44, from = '', subject = '', body, emailId = '', user, clientId = '' }) {
  const clientesPage = await base44.entities.Client.filter({}, { limit: 300 });
  const clientes = clientesPage.items || [];

  const listaClientes = clientes.slice(0, 200).map(c => `- ${c.name}`).join('\n');
  const prompt = `Eres el asistente de entrada de solicitudes de una empresa de mantenimiento de climatización e instalaciones.
Analiza este correo y extrae la solicitud de trabajo.

De: ${from || '(desconocido)'}
Asunto: ${subject || '(sin asunto)'}
Cuerpo:
"""${body}"""

Devuelve:
- tipo: 'presupuesto' si piden precio, oferta o presupuesto; 'incidencia' si avisan de una avería, fuga, ruido, máquina parada o urgencia; 'tarea' para cualquier otro encargo.
- titulo: máximo 80 caracteres, concreto, con el cliente si se conoce (ej. "Presupuesto sustitución de máquina - Clínica Sol").
- resumen: 1 a 3 frases con lo que piden, sin inventar nada.
- cliente_nombre: empresa o persona para la que es el trabajo. Si coincide con alguno de la lista de clientes, escribe el nombre EXACTAMENTE como aparece en la lista.
- prioridad: 'alta' si es urgente o hay parada, 'media' si es normal, 'baja' si es informativo.
- partidas: solo si el correo detalla conceptos concretos que habría que presupuestar; cada una con concepto, cantidad y unidad (ud, m, m2, kg, h, global). Si no los detalla, devuelve lista vacía.

Clientes de la empresa:
${listaClientes || '(sin clientes cargados)'}`;

  const res = await base44.integrations.Core.InvokeLLM({ prompt, response_json_schema: SCHEMA });

  const tipo = ['presupuesto', 'incidencia', 'tarea'].includes(res?.tipo) ? res.tipo : 'tarea';
  const titulo = String(res?.titulo || subject || 'Solicitud recibida').slice(0, 160);
  const cliente = (clientId ? clientes.find(c => c.id === clientId) : null) || matchCliente(clientes, res?.cliente_nombre);

  const tarea = await base44.entities.TareaPendiente.create({
    titulo,
    tipo,
    estado: 'nueva',
    prioridad: ['baja', 'media', 'alta'].includes(res?.prioridad) ? res.prioridad : 'media',
    cliente_nombre: cliente?.name || String(res?.cliente_nombre || '').slice(0, 160),
    client_id: cliente?.id || '',
    resumen: String(res?.resumen || '').slice(0, 1000),
    texto_original: body,
    partidas: (res?.partidas || []).slice(0, 20),
    email_de: from,
    email_asunto: subject,
    email_id: emailId,
    origen: from || subject ? 'email' : 'manual',
    fecha_entrada: hoy(),
    created_by_name: user?.full_name || ''
  });

  let presupuesto = null;
  if (cliente) {
    presupuesto = await crearPresupuesto({ base44, tarea, cliente, user });
    tarea.estado = 'en_estudio';
    tarea.presupuesto_numero = presupuesto.numero;
    tarea.presupuesto_id = presupuesto.id;
  }

  return { tarea, presupuesto, clienteEncontrado: !!cliente };
}