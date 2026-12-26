import { createClientFromRequest } from 'npm:@base44/sdk@0.8.25';
import { verifySessionToken } from '../../shared/auth.ts';
import { extraerValores } from './valores.ts';

/**
 * Cuentas y lecturas de Shelly Cloud. La clave de cada cuenta se queda en el
 * servidor: al navegador solo llegan los datos de la cuenta y los valores.
 * Con sesión de trabajador todo se limita a su empresa.
 */

const SERVIDOR_VALIDO = /^[a-z0-9-]+(\.[a-z0-9-]+)*\.shelly\.cloud$/;
const MAX_POR_PETICION = 10; // límite de Shelly Cloud
const PAUSA_MS = 1100; // Shelly admite una petición por segundo

const limpiarServidor = (s: any) =>
  String(s || '').trim().toLowerCase().replace(/^https?:\/\//, '').replace(/[/:].*$/, '');

const limpiarId = (s: any) => {
  const id = String(s || '').trim();
  return /^[0-9a-f:]+$/i.test(id) ? id.replace(/:/g, '').toLowerCase() : id;
};

const publica = ({ auth_key, ...cuenta }: any) => ({ ...cuenta, tiene_clave: !!auth_key });

async function leerCuenta(cuenta: any) {
  const ids = (cuenta.dispositivos || []).map((d: any) => d.id);
  const dispositivos: Record<string, any> = {};
  try {
    if (!SERVIDOR_VALIDO.test(cuenta.servidor)) throw new Error('El servidor de Shelly no es válido');
    for (let i = 0; i < ids.length; i += MAX_POR_PETICION) {
      if (i) await new Promise((r) => setTimeout(r, PAUSA_MS));
      const res = await fetch(`https://${cuenta.servidor}/v2/devices/api/get?auth_key=${encodeURIComponent(cuenta.auth_key)}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ids: ids.slice(i, i + MAX_POR_PETICION), select: ['status'] }),
        signal: AbortSignal.timeout(10000),
      });
      const data = await res.json().catch(() => null);
      if (res.status === 401 || res.status === 403) throw new Error('Shelly rechaza la clave de autorización');
      if (res.status === 429) throw new Error('Demasiadas consultas seguidas a Shelly. Espera unos segundos.');
      if (!res.ok || !Array.isArray(data)) {
        throw new Error(data?.data?.messages?.join('. ') || data?.error || `Shelly no responde correctamente (${res.status})`);
      }
      for (const d of data) {
        dispositivos[String(d.id)] = { online: d.online === 1 || d.online === true, valores: extraerValores(d.status) };
      }
    }
    return { cuenta_id: cuenta.id, dispositivos };
  } catch (e: any) {
    // Los fallos de red pueden incluir la dirección con la clave: no se reenvían.
    const deRed = e?.name === 'TimeoutError' || e instanceof TypeError;
    return { cuenta_id: cuenta.id, dispositivos, error: deRed ? 'No se pudo conectar con el servidor de Shelly' : e.message };
  }
}

export default async function (req: Request): Promise<Response> {
  try {
    const base44 = createClientFromRequest(req);
    const body = await req.json().catch(() => ({}));
    const sr: any = base44.asServiceRole.entities;

    // ── Autenticación ─────────────────────────────────────────────
    const session: any = body.session_token ? await verifySessionToken(body.session_token) : null;
    let email = session?.email;
    if (!session) {
      const me: any = await base44.auth.me().catch(() => null);
      if (!me) return Response.json({ error: 'No autenticado' }, { status: 401 });
      if (me.role !== 'admin') return Response.json({ error: 'Sin acceso al bloque de Automatización' }, { status: 403 });
      email = me.email;
    }
    const tech = email ? (await sr.Technician.filter({ email }))[0] : null;
    if (session) {
      const permitido = tech && tech.status !== 'inactive' && tech.company_id
        && (tech.is_admin === true || tech.permisos?.ver_automatizacion === true);
      if (!permitido) return Response.json({ error: 'Sin acceso al bloque de Automatización' }, { status: 403 });
    }

    const buscar = async (id: string) => {
      const cuenta = id ? (await sr.ShellyCuenta.filter({ id }))[0] : null;
      return cuenta && (!session || cuenta.company_id === tech.company_id) ? cuenta : null;
    };
    const listar = () => (session
      ? sr.ShellyCuenta.filter({ company_id: tech.company_id }, 'nombre')
      : sr.ShellyCuenta.list('nombre'));

    if (body.action === 'list') {
      return Response.json({ data: (await listar()).map(publica) });
    }

    if (body.action === 'status') {
      const cuentas = (await listar()).filter((c: any) => c.dispositivos?.length);
      const data = [];
      for (let i = 0; i < cuentas.length; i += 5) {
        data.push(...await Promise.all(cuentas.slice(i, i + 5).map(leerCuenta)));
      }
      return Response.json({ data });
    }

    if (body.action === 'save') {
      const r = body.record || {};
      const existente = body.id ? await buscar(body.id) : null;
      if (body.id && !existente) return Response.json({ error: 'Cuenta no encontrada' }, { status: 404 });

      const servidor = limpiarServidor(r.servidor);
      const auth_key = String(r.auth_key || '').trim();
      if (!String(r.nombre || '').trim()) return Response.json({ error: 'Ponle un nombre a la instalación' }, { status: 400 });
      if (!SERVIDOR_VALIDO.test(servidor)) {
        return Response.json({ error: 'El servidor debe terminar en .shelly.cloud (ej. shelly-103-eu.shelly.cloud)' }, { status: 400 });
      }
      // La clave guardada solo vale para su servidor: si cambia, hay que volver a escribirla.
      if (!auth_key && existente?.servidor !== servidor) {
        return Response.json({ error: 'Escribe la clave de autorización' }, { status: 400 });
      }

      const vistos = new Set<string>();
      const dispositivos = (Array.isArray(r.dispositivos) ? r.dispositivos : [])
        .map((d: any) => ({ id: limpiarId(d.id), nombre: String(d.nombre || '').trim(), ubicacion: String(d.ubicacion || '').trim() }))
        .filter((d: any) => d.id && !vistos.has(d.id) && vistos.add(d.id));

      const datos: any = { nombre: String(r.nombre).trim(), servidor, dispositivos };
      if (auth_key) datos.auth_key = auth_key;
      const data = existente
        ? await sr.ShellyCuenta.update(existente.id, datos)
        : await sr.ShellyCuenta.create({ ...datos, company_id: tech?.company_id || '', created_by_name: tech?.name || '' });
      return Response.json({ data: publica(data) });
    }

    if (body.action === 'delete') {
      const cuenta = await buscar(body.id);
      if (!cuenta) return Response.json({ error: 'Cuenta no encontrada' }, { status: 404 });
      await sr.ShellyCuenta.delete(cuenta.id);
      return Response.json({ data: { ok: true } });
    }

    return Response.json({ error: 'Acción no válida' }, { status: 400 });
  } catch (e: any) {
    return Response.json({ error: e?.message || 'Error inesperado' }, { status: 500 });
  }
}