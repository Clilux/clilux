import { verifySessionToken } from './auth.ts';

/**
 * Identifica a quien llama a una función del ERP.
 * - Trabajador con sesión propia: gerente o con permiso de ERP, limitado a su empresa.
 * - Administrador de la plataforma: si indica un trabajador, actúa en su empresa;
 *   si no, companyId queda en null (todas las empresas).
 */
export async function accesoErp(base44: any, body: any): Promise<any> {
  const session: any = body.session_token ? await verifySessionToken(body.session_token) : null;
  let admin: any = null;
  if (!session) {
    try { admin = await base44.auth.me(); } catch { /* no autenticado vía Base44 */ }
    if (admin?.role !== 'admin') return { error: 'No autenticado', status: 401 };
  }
  const pedido = String(body.technician_email || '');
  if (session && pedido && (session.email || '').toLowerCase() !== pedido.toLowerCase()) {
    return { error: 'La sesión no coincide con el técnico solicitado', status: 403 };
  }
  const email = session?.email || pedido;
  if (!email) return { companyId: null, nombre: admin.full_name || '' };

  const tech = (await base44.asServiceRole.entities.Technician.filter({ email }))[0];
  if (!tech || tech.status === 'inactive') return { error: 'Técnico no encontrado o inactivo', status: 403 };
  if (tech.is_admin !== true && tech.permisos?.ver_erp !== true) {
    return { error: 'Sin acceso al módulo ERP', status: 403 };
  }
  if (!tech.company_id) return { error: 'Tu usuario no tiene empresa asignada', status: 403 };
  return { companyId: tech.company_id, nombre: tech.name || '' };
}