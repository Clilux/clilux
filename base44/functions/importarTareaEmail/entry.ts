import { createClientFromRequest } from 'npm:@base44/sdk@0.8.54';
import { importarSolicitud, crearPresupuesto } from '../../shared/tareas.ts';

/**
 * Entrada manual de solicitudes a la pizarra de tareas pendientes.
 *
 *  accion: 'importar'   -> analiza un correo (o un texto pegado) y crea la tarea.
 *                          Si identifica al cliente, crea además el presupuesto en estudio.
 *  accion: 'presupuesto'-> genera el presupuesto de una tarea ya existente.
 */
export default async function (req) {
  try {
    const base44 = createClientFromRequest(req);
    const user = await base44.auth.me().catch((e) => (e.status === 401 ? null : Promise.reject(e)));
    if (!user) return Response.json({ error: 'Unauthorized' }, { status: 401 });

    const payload = await req.json().catch(() => ({}));
    const accion = payload.accion || 'importar';

    if (accion === 'presupuesto') {
      const { tarea_id, client_id } = payload;
      if (!tarea_id) return Response.json({ error: 'tarea_id is required' }, { status: 400 });

      const tarea = await base44.entities.TareaPendiente.get(tarea_id).catch((e) => (e.status === 404 ? null : Promise.reject(e)));
      if (!tarea) return Response.json({ error: 'Not found' }, { status: 404 });

      const clientesPage = await base44.entities.Client.filter({}, { limit: 300 });
      const cliente = (clientesPage.items || []).find(c => c.id === (client_id || tarea.client_id));
      if (!cliente) return Response.json({ error: 'Falta asignar el cliente' }, { status: 400 });

      const presupuesto = await crearPresupuesto({ base44, tarea, cliente, user });
      return Response.json({ presupuesto, cliente });
    }

    const from = String(payload.from || '').slice(0, 200);
    const subject = String(payload.subject || '').slice(0, 300);
    const cuerpo = String(payload.body || payload.texto || '').trim().slice(0, 12000);
    if (!cuerpo) return Response.json({ error: 'El correo no tiene texto' }, { status: 400 });

    const res = await importarSolicitud({ base44, from, subject, body: cuerpo, user, clientId: payload.client_id || '' });
    return Response.json(res);
  } catch (error) {
    return Response.json({ error: error.message }, { status: 500 });
  }
}