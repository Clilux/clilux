import { createClientFromRequest } from 'npm:@base44/sdk@0.8.54';

/**
 * Entrada de solicitudes a la pizarra de tareas pendientes.
 *
 *  accion: 'importar'   -> analiza un correo (o un texto pegado) y crea la tarea.
 *                          Si identifica al cliente, crea además el presupuesto en estudio.
 *  accion: 'presupuesto'-> genera el presupuesto de una tarea ya existente.
 */

const SCHEMA = {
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

const hoy = () => new Date().toISOString().slice(0, 10);
const norm = (s) => String(s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim();

function matchCliente(clientes, nombre) {
  const n = norm(nombre);
  if (!n) return null;
  return clientes.find(c => norm(c.name) === n)
    || clientes.find(c => norm(c.name).includes(n) || n.includes(norm(c.name)))
    || null;
}

function numeroPresupuesto(presupuestos) {
  const head = `PRES-${new Date().getFullYear()}-`;
  const max = (presupuestos || []).reduce((m, p) => {
    const num = (p.numero || '').startsWith(head) ? parseInt(p.numero.slice(head.length), 10) || 0 : 0;
    return Math.max(m, num);
  }, 0);
  return `${head}${String(max + 1).padStart(3, '0')}`;
}

function lineasDesde(partidas, titulo) {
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

export default async function (req) {
  try {
    const base44 = createClientFromRequest(req);
    const user = await base44.auth.me().catch((e) => (e.status === 401 ? null : Promise.reject(e)));
    if (!user) return Response.json({ error: 'Unauthorized' }, { status: 401 });

    const payload = await req.json().catch(() => ({}));
    const accion = payload.accion || 'importar';

    const clientesPage = await base44.entities.Client.filter({}, { limit: 300 });
    const clientes = clientesPage.items || [];

    // ─── Generar el presupuesto de una tarea existente ───
    if (accion === 'presupuesto') {
      const { tarea_id, client_id } = payload;
      if (!tarea_id) return Response.json({ error: 'tarea_id is required' }, { status: 400 });

      const tarea = await base44.entities.TareaPendiente.get(tarea_id).catch((e) => (e.status === 404 ? null : Promise.reject(e)));
      if (!tarea) return Response.json({ error: 'Not found' }, { status: 404 });

      const cliente = clientes.find(c => c.id === (client_id || tarea.client_id));
      if (!cliente) return Response.json({ error: 'Falta asignar el cliente' }, { status: 400 });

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
        created_by_name: user.full_name || ''
      });

      await base44.entities.TareaPendiente.update(tarea.id, {
        client_id: cliente.id,
        cliente_nombre: cliente.name,
        estado: 'en_estudio',
        presupuesto_id: presupuesto.id,
        presupuesto_numero: presupuesto.numero
      });

      return Response.json({ presupuesto, cliente });
    }

    // ─── Importar un correo / texto ───
    const from = String(payload.from || '').slice(0, 200);
    const subject = String(payload.subject || '').slice(0, 300);
    const cuerpo = String(payload.body || payload.texto || '').trim().slice(0, 12000);
    if (!cuerpo) return Response.json({ error: 'El correo no tiene texto' }, { status: 400 });

    const listaClientes = clientes.slice(0, 200).map(c => `- ${c.name}`).join('\n');
    const prompt = `Eres el asistente de entrada de solicitudes de una empresa de mantenimiento de climatización e instalaciones.
Analiza este correo y extrae la solicitud de trabajo.

De: ${from || '(desconocido)'}
Asunto: ${subject || '(sin asunto)'}
Cuerpo:
"""${cuerpo}"""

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
    const cliente = matchCliente(clientes, res?.cliente_nombre);

    const tarea = await base44.entities.TareaPendiente.create({
      titulo,
      tipo,
      estado: 'nueva',
      prioridad: ['baja', 'media', 'alta'].includes(res?.prioridad) ? res.prioridad : 'media',
      cliente_nombre: cliente?.name || String(res?.cliente_nombre || '').slice(0, 160),
      client_id: cliente?.id || '',
      resumen: String(res?.resumen || '').slice(0, 1000),
      texto_original: cuerpo,
      partidas: (res?.partidas || []).slice(0, 20),
      email_de: from,
      email_asunto: subject,
      origen: from || subject ? 'email' : 'manual',
      fecha_entrada: hoy(),
      created_by_name: user.full_name || ''
    });

    let presupuesto = null;
    if (cliente) {
      const presupuestosPage = await base44.entities.Presupuesto.filter({}, { limit: 300 });
      presupuesto = await base44.entities.Presupuesto.create({
        numero: numeroPresupuesto(presupuestosPage.items || []),
        titulo: titulo.slice(0, 120),
        client_id: cliente.id,
        cliente_nombre: cliente.name,
        fecha: hoy(),
        status: 'borrador',
        lineas: lineasDesde(res?.partidas, titulo),
        subtotal: 0,
        iva: 21,
        total: 0,
        observaciones: `Solicitud del cliente${from ? ` (correo de ${from}${subject ? ` — ${subject}` : ''})` : ''}:\n\n${cuerpo}`,
        origen_tipo: 'tarea_pendiente',
        origen_id: tarea.id,
        created_by_name: user.full_name || ''
      });
      await base44.entities.TareaPendiente.update(tarea.id, {
        estado: 'en_estudio',
        presupuesto_id: presupuesto.id,
        presupuesto_numero: presupuesto.numero
      });
      tarea.estado = 'en_estudio';
      tarea.presupuesto_numero = presupuesto.numero;
    }

    return Response.json({ tarea, presupuesto, clienteEncontrado: !!cliente });
  } catch (error) {
    return Response.json({ error: error.message }, { status: 500 });
  }
}