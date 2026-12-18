import { createClientFromRequest } from 'npm:@base44/sdk@0.8.25';
import { verifySessionToken } from '../../shared/auth.ts';

/**
 * Lee una factura de proveedor (PDF o foto) y devuelve las líneas, importes y
 * datos del documento para poder crear la compra sin teclearla.
 */
export default async function (req: Request): Promise<Response> {
  try {
    const base44 = createClientFromRequest(req);
    const body = await req.json().catch(() => ({}));
    const { technician_email, file_url } = body;

    if (!file_url) return Response.json({ error: 'file_url requerido' }, { status: 400 });

    const session = body.session_token ? await verifySessionToken(body.session_token) : null;
    let isPlatformAdmin = false;
    if (!session) {
      try {
        const me = await base44.auth.me();
        if (me && me.role === 'admin') isPlatformAdmin = true;
      } catch { /* sin sesión Base44 */ }
    }
    if (!session && !isPlatformAdmin) {
      return Response.json({ error: 'No autenticado' }, { status: 401 });
    }
    if (session && technician_email && (session.email || '').toLowerCase() !== (technician_email || '').toLowerCase()) {
      return Response.json({ error: 'La sesión no coincide con el trabajador' }, { status: 403 });
    }

    const data = await base44.asServiceRole.integrations.Core.InvokeLLM({
      prompt: `Eres un asistente contable. Analiza el documento adjunto, que es una factura de proveedor (puede ser un PDF o una foto).

Devuelve EXACTAMENTE lo que aparece impreso en la factura:
- proveedor: razón social del emisor de la factura.
- cif: CIF/NIF del proveedor si aparece.
- num_factura: número de la factura.
- fecha: fecha de emisión en formato YYYY-MM-DD.
- fecha_pago: fecha de vencimiento o de pago si aparece en el documento; si no aparece, devuelve una cadena vacía.
- lineas: una entrada por cada concepto facturado, con concepto (descripción tal cual), cantidad (número), unidad (ud, h, kg, l, m...; si no aparece usa "ud"), precio_unitario (precio sin IVA) y descuento (porcentaje de la línea, 0 si no hay).
- iva: porcentaje de IVA aplicado (número, por ejemplo 21).
- subtotal: base imponible sin IVA.
- total: importe total de la factura con IVA.
- gasto_tipo: clasifica el gasto en una de estas categorías: productos (material o mercancía), gasolina (combustible y carburante), alquileres (alquiler de locales, vehículos o maquinaria), seguros (pólizas), inversiones (maquinaria o equipos de inversión), servicios (mantenimiento, gestoría, suministros, reparaciones) u otros.

Si algún importe no aparece, calcúlalo a partir de las líneas. No inventes líneas que no estén en la factura.`,
      file_urls: [file_url],
      response_json_schema: {
        type: 'object',
        properties: {
          proveedor: { type: 'string' },
          cif: { type: 'string' },
          num_factura: { type: 'string' },
          fecha: { type: 'string' },
          fecha_pago: { type: 'string' },
          iva: { type: 'number' },
          subtotal: { type: 'number' },
          total: { type: 'number' },
          gasto_tipo: {
            type: 'string',
            enum: ['productos', 'gasolina', 'alquileres', 'seguros', 'inversiones', 'servicios', 'otros'],
          },
          lineas: {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                concepto: { type: 'string' },
                cantidad: { type: 'number' },
                unidad: { type: 'string' },
                precio_unitario: { type: 'number' },
                descuento: { type: 'number' },
              },
            },
          },
        },
      },
    });

    return Response.json({ data });
  } catch (error) {
    return Response.json({ error: error?.message || String(error) }, { status: 500 });
  }
}