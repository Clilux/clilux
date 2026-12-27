import { createClientFromRequest } from 'npm:@base44/sdk@0.8.54';

/** Proceso diario: genera las cuotas periódicas de todas las empresas. Solo administrador. */
export default async function (req: Request): Promise<Response> {
  try {
    const base44 = createClientFromRequest(req);
    const user = await base44.auth.me().catch((e: any) => (e.status === 401 ? null : Promise.reject(e)));
    if (!user) return Response.json({ error: 'No autenticado' }, { status: 401 });
    if (user.role !== 'admin') return Response.json({ error: 'Solo administrador' }, { status: 403 });

    const res = await base44.functions.invoke('facturacion', { action: 'periodicas_generar' });
    return Response.json(res.data.data);
  } catch (e: any) {
    return Response.json({ error: e?.response?.data?.error || e?.message || 'Error inesperado' }, { status: 500 });
  }
}