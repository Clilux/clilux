import { createClientFromRequest } from 'npm:@base44/sdk@0.8.25';
import { verifySessionToken } from '../../shared/auth.ts';

/**
 * Importación de catálogos (PDF, Excel o CSV) para el módulo ERP.
 * Se ejecuta en el servidor para que funcione también con sesión propia de
 * trabajador (sin usuario Base44): el archivo viaja en base64, se sube con
 * service role y la extracción de artículos se hace con la IA del servidor.
 */

const ESQUEMA = {
  type: 'object',
  properties: {
    articulos: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          nombre: { type: 'string', description: 'Nombre del artículo o servicio' },
          codigo: { type: 'string', description: 'Código o referencia del artículo' },
          referencia_fabricante: { type: 'string', description: 'Referencia del fabricante tal cual figura en la tarifa' },
          descripcion: { type: 'string', description: 'Descripción adicional' },
          unidad: { type: 'string', description: 'Unidad de medida: ud, m, m2, m3, kg, l, h' },
          pvp: { type: 'number', description: 'Precio unitario sin IVA' },
          familia: { type: 'string', description: 'Familia o grupo del artículo' },
          fabricante: { type: 'string', description: 'Marca o fabricante' },
        },
        required: ['nombre'],
      },
    },
  },
  required: ['articulos'],
};

const PROMPT = `Analiza el documento adjunto (tarifa, catálogo o listado de precios) y extrae TODOS los artículos que contenga.
Para cada artículo devuelve: nombre, codigo (código del artículo si aparece), referencia_fabricante (la referencia del fabricante tal cual figura, es muy importante conservarla para futuras actualizaciones de tarifa), descripcion, unidad de medida, pvp (precio unitario sin IVA, en número), familia (grupo o capítulo al que pertenece) y fabricante (marca).
Reglas: no inventes artículos que no estén en el documento; si un dato no aparece, déjalo vacío y pon 0 en el pvp; conserva los nombres tal cual figuran.`;

export default async function (req: Request): Promise<Response> {
  try {
    const base44 = createClientFromRequest(req);
    const body = await req.json().catch(() => ({}));
    const { filename, file_base64, content_type, session_token } = body;

    if (!filename || !file_base64) {
      return Response.json({ error: 'filename y file_base64 requeridos' }, { status: 400 });
    }

    // ── Autenticación: token de sesión firmado o admin de plataforma ──
    const session = session_token ? await verifySessionToken(session_token) : null;
    let isPlatformAdmin = false;
    if (!session) {
      try {
        const me = await base44.auth.me();
        if (me && me.role === 'admin') isPlatformAdmin = true;
      } catch { /* no autenticado vía Base44 */ }
    }
    if (!session && !isPlatformAdmin) {
      return Response.json({ error: 'No autenticado' }, { status: 401 });
    }

    // El catálogo es del módulo ERP: solo gerente o quien tenga el acceso concedido.
    if (session) {
      const email = (session.email || '').trim().toLowerCase();
      const techs = await base44.asServiceRole.entities.Technician.list();
      const tech = techs.find((t: any) => (t.email || '').trim().toLowerCase() === email);
      if (!tech || tech.status === 'inactive') {
        return Response.json({ error: 'Trabajador no encontrado o inactivo' }, { status: 403 });
      }
      if (!(tech.is_admin === true || tech.permisos?.ver_erp === true)) {
        return Response.json({ error: 'Sin acceso al módulo ERP' }, { status: 403 });
      }
    }

    // ── Subida del documento ──────────────────────────────────────
    const bin = atob(file_base64);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    const file = new File([bytes], filename, { type: content_type || 'application/octet-stream' });
    const up = await base44.asServiceRole.integrations.Core.UploadPublicFile({ file });

    // ── Extracción de artículos ───────────────────────────────────
    const esHoja = /\.(csv|xlsx|xls|json)$/i.test(filename);
    let salida: any;
    if (esHoja) {
      const res = await base44.asServiceRole.integrations.Core.ExtractDataFromUploadedFile({
        file_url: up.file_url,
        json_schema: ESQUEMA,
      });
      if (res?.status === 'error') {
        return Response.json({ error: res.details || 'No se pudo leer el fichero' }, { status: 400 });
      }
      salida = res?.output;
    } else {
      salida = await base44.asServiceRole.integrations.Core.InvokeLLM({
        prompt: PROMPT,
        file_urls: [up.file_url],
        response_json_schema: ESQUEMA,
      });
    }

    const bruto = salida?.articulos ?? (Array.isArray(salida) ? salida : []);
    const articulos = (Array.isArray(bruto) ? bruto : [])
      .flatMap((a: any) => (Array.isArray(a?.articulos) ? a.articulos : [a]))
      .filter((a: any) => a && typeof a === 'object');
    if (!articulos.length) {
      return Response.json({ error: 'No se han reconocido artículos en el documento' }, { status: 400 });
    }

    return Response.json({ articulos });
  } catch (error) {
    return Response.json({ error: error?.message || String(error) }, { status: 500 });
  }
}