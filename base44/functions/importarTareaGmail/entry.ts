import { createClientFromRequest } from 'npm:@base44/sdk@0.8.54';
import { importarSolicitud } from '../../shared/tareas.ts';

/**
 * Convierte en tareas los correos nuevos de Gmail que hablan de presupuestos o incidencias.
 * Lo llama el workflow "Tareas desde Gmail" cuando el conector avisa de correo nuevo.
 */

const RELEVANTE = /(presupuesto|incidencia|oferta|aver[ií]a|reparaci[oó]n|solicitud|urgente)/i;
const ETIQUETAS_SISTEMA = [
  'INBOX', 'UNREAD', 'STARRED', 'IMPORTANT', 'SENT', 'DRAFT', 'SPAM', 'TRASH', 'CHAT',
  'CATEGORY_PERSONAL', 'CATEGORY_SOCIAL', 'CATEGORY_PROMOTIONS', 'CATEGORY_UPDATES', 'CATEGORY_FORUMS'
];

function decodificar(data) {
  if (!data) return '';
  try {
    const b64 = data.replace(/-/g, '+').replace(/_/g, '/');
    const bytes = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
    return new TextDecoder('utf-8').decode(bytes);
  } catch {
    return '';
  }
}

function extraerTexto(payload) {
  const partes = [];
  const visitar = (p) => {
    if (!p) return;
    if (p.body?.data && (p.mimeType === 'text/plain' || p.mimeType === 'text/html')) {
      partes.push({ tipo: p.mimeType, texto: decodificar(p.body.data) });
    }
    (p.parts || []).forEach(visitar);
  };
  visitar(payload);

  const plano = partes.filter(p => p.tipo === 'text/plain').map(p => p.texto).join('\n').trim();
  if (plano) return plano;

  return partes
    .filter(p => p.tipo === 'text/html')
    .map(p => p.texto)
    .join('\n')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export default async function (req) {
  try {
    const base44 = createClientFromRequest(req);
    const user = await base44.auth.me().catch((e) => (e.status === 401 ? null : Promise.reject(e)));
    if (!user) return Response.json({ error: 'Unauthorized' }, { status: 401 });
    if (user.role !== 'admin') return Response.json({ error: 'Forbidden' }, { status: 403 });

    const body = await req.json().catch(() => ({}));
    const messageIds = body?.data?.new_message_ids || [];
    if (!messageIds.length) return Response.json({ procesados: 0, creadas: [] });

    const { accessToken } = await base44.asServiceRole.connectors.getConnection('gmail');
    const authHeader = { Authorization: `Bearer ${accessToken}` };

    const labelsRes = await fetch('https://gmail.googleapis.com/gmail/v1/users/me/labels', {
      headers: authHeader,
      signal: AbortSignal.timeout(10000)
    });
    const labelsData = labelsRes.ok ? await labelsRes.json() : { labels: [] };
    const nombreEtiqueta = {};
    for (const l of labelsData.labels || []) nombreEtiqueta[l.id] = l.name || '';

    const creadas = [];

    for (const messageId of messageIds.slice(0, 5)) {
      const yaExiste = await base44.asServiceRole.entities.TareaPendiente.filter({ email_id: messageId }, { limit: 1 });
      if ((yaExiste.items || []).length) continue;

      const res = await fetch(
        `https://gmail.googleapis.com/gmail/v1/users/me/messages/${messageId}?format=full`,
        { headers: authHeader, signal: AbortSignal.timeout(15000) }
      );
      if (!res.ok) continue;
      const msg = await res.json();

      const etiquetasMsg = msg.labelIds || [];
      if (etiquetasMsg.includes('SENT') || etiquetasMsg.includes('DRAFT')) continue;

      const cabeceras = {};
      for (const h of msg.payload?.headers || []) cabeceras[(h.name || '').toLowerCase()] = h.value;
      const asunto = cabeceras.subject || '';
      const de = cabeceras.from || '';
      const texto = extraerTexto(msg.payload);

      const etiquetas = etiquetasMsg
        .map(id => nombreEtiqueta[id] || id)
        .filter(n => !ETIQUETAS_SISTEMA.includes(n));
      const porEtiqueta = etiquetas.some(n => RELEVANTE.test(n));
      const porTexto = RELEVANTE.test(asunto) || RELEVANTE.test(texto.slice(0, 1500));
      if (!porEtiqueta && !porTexto) continue;

      const r = await importarSolicitud({
        base44,
        from: de,
        subject: asunto,
        body: (texto || asunto).slice(0, 12000),
        emailId: messageId,
        user
      });

      creadas.push({
        email_id: messageId,
        titulo: r.tarea.titulo,
        presupuesto: r.presupuesto?.numero || null
      });
    }

    return Response.json({ procesados: creadas.length, creadas });
  } catch (error) {
    return Response.json({ error: error.message }, { status: 500 });
  }
}