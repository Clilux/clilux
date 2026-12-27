import { createClientFromRequest } from 'npm:@base44/sdk@0.8.54';
import { accesoErp } from '../../shared/erp-acceso.ts';
import { calcular, normalizarNif, redondear } from './calculo.ts';
import { Aviso, SERIES, configDe, emitir, estadoCobro } from './emision.ts';
import { libros } from './libros.ts';
import { facturaPDF } from './pdf.ts';
import * as periodicas from './periodicas.ts';

/**
 * Facturación de venta. Es el único sitio que escribe facturas: los borradores
 * se editan y se borran; una factura emitida ya no cambia, solo se cobra o se
 * corrige con una rectificativa.
 */

const FECHA = /^\d{4}-\d{2}-\d{2}$/;
const REGIMENES = ['general', 'isp', 'exenta'];
const EMAIL = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;

export default async function (req: Request): Promise<Response> {
  try {
    const base44 = createClientFromRequest(req);
    const body: any = await req.json().catch(() => ({}));
    const acceso = await accesoErp(base44, body);
    if (acceso.error) return Response.json({ error: acceso.error }, { status: acceso.status });

    const sr: any = base44.asServiceRole.entities;
    const empresaId: string = acceso.companyId || body.company_id || '';

    const factura = async () => {
      const f = body.id ? (await sr.Factura.filter({ id: body.id }))[0] : null;
      if (!f || (acceso.companyId && f.company_id !== acceso.companyId)) throw new Aviso('Factura no encontrada', 404);
      return f;
    };
    const emitida = async () => {
      const f = await factura();
      if (f.status === 'borrador') throw new Aviso('Primero hay que emitir la factura');
      return f;
    };
    const conEmpresa = () => { if (!empresaId) throw new Aviso('Falta indicar la empresa'); return empresaId; };

    const acciones: Record<string, () => Promise<any>> = {
      // ── Borradores ──────────────────────────────────────────────
      guardar: async () => {
        const r = body.record || {};
        const previa = body.id ? await factura() : null;
        if (previa && previa.status !== 'borrador') {
          throw new Aviso('Una factura emitida no se puede modificar. Haz una rectificativa.', 409);
        }
        const rectificativa = previa?.tipo === 'rectificativa';
        const cliente = (await sr.Client.filter({ id: rectificativa ? previa.client_id : r.client_id }))[0];
        if (!cliente || (acceso.companyId && cliente.company_id !== acceso.companyId)) throw new Aviso('Selecciona un cliente de tu empresa');
        if (!cliente.company_id) throw new Aviso('El cliente no tiene empresa asignada');
        if (!FECHA.test(r.fecha || '')) throw new Aviso('Indica la fecha de la factura');
        const regimen = REGIMENES.includes(r.regimen) ? r.regimen : 'general';

        // Un albarán o parte solo se factura una vez.
        if (!previa && r.origen_tipo === 'albaran' && r.origen_id) {
          const otra = (await sr.Factura.filter({ company_id: cliente.company_id, origen_id: r.origen_id })).find((f: any) => !((f.total || 0) + (f.importe_rectificado || 0) <= 0));
          if (otra) throw new Aviso(`${r.origen_numero || 'Este documento'} ya está en ${otra.numero ? `la factura ${otra.numero}` : 'un borrador de factura'}`, 409);
        }

        const datos: any = {
          ...calcular(r.lineas, regimen, Number(r.iva ?? 21)),
          client_id: cliente.id,
          cliente_nombre: cliente.name,
          client_email: cliente.email || '',
          fecha: r.fecha,
          fecha_operacion: FECHA.test(r.fecha_operacion || '') ? r.fecha_operacion : null,
          fecha_cobro: FECHA.test(r.fecha_cobro || '') ? r.fecha_cobro : null,
          forma_pago: r.forma_pago || 'transferencia',
          regimen,
          mencion_exencion: String(r.mencion_exencion || '').trim(),
          observaciones: r.observaciones || '',
          notas: r.notas || '',
        };
        if (previa) return sr.Factura.update(previa.id, datos);
        return sr.Factura.create({
          ...datos,
          tipo: 'ordinaria',
          status: 'borrador',
          estado_cobro: 'pendiente',
          numero: '',
          origen_tipo: r.origen_tipo || '',
          origen_id: r.origen_id || '',
          origen_numero: r.origen_numero || '',
          albaran_id: r.origen_tipo === 'albaran' ? r.origen_id : '',
          presupuesto_id: r.origen_tipo === 'presupuesto' ? r.origen_id : '',
          company_id: cliente.company_id,
          created_by_name: acceso.nombre,
        });
      },

      eliminar: async () => {
        const f = await factura();
        if (f.status !== 'borrador') throw new Aviso('Una factura emitida no se puede eliminar. Haz una rectificativa.', 409);
        await sr.Factura.delete(f.id);
        return { ok: true };
      },

      // ── Emisión y rectificación ─────────────────────────────────
      emitir: async () => {
        const f = await factura();
        return emitir(sr, f.id, f.company_id);
      },

      rectificar: async () => {
        const f = await emitida();
        if (f.tipo === 'rectificativa') throw new Aviso('Una rectificativa no se rectifica desde aquí. Hazlo sobre la factura original.');
        const motivo = String(body.motivo || '').trim();
        if (!motivo) throw new Aviso('Indica el motivo de la rectificación');
        const abierta = (await sr.Factura.filter({ company_id: f.company_id, rectifica_id: f.id, status: 'borrador' }))[0];
        if (abierta) throw new Aviso('Ya hay un borrador de rectificativa para esta factura', 409);
        const lineas = f.lineas.map((l: any) => ({ ...l, cantidad: -l.cantidad }));
        return sr.Factura.create({
          ...calcular(lineas, f.regimen),
          tipo: 'rectificativa',
          status: 'borrador',
          estado_cobro: 'pendiente',
          numero: '',
          rectifica_id: f.id,
          rectifica_numero: f.numero,
          rectifica_fecha: f.fecha,
          motivo_tipo: body.motivo_tipo === 'devolucion' ? 'devolucion' : 'error',
          motivo_rectificacion: motivo,
          client_id: f.client_id,
          cliente_nombre: f.cliente_nombre,
          client_email: f.client_email || '',
          fecha: body.fecha && FECHA.test(body.fecha) ? body.fecha : f.fecha,
          forma_pago: f.forma_pago,
          regimen: f.regimen,
          mencion_exencion: f.mencion_exencion || '',
          company_id: f.company_id,
          created_by_name: acceso.nombre,
        });
      },

      // ── Cobros ──────────────────────────────────────────────────
      cobros: async () => {
        const f = await emitida();
        if (f.tipo === 'rectificativa') throw new Aviso('Las devoluciones se registran en la factura original');
        const pagos = (Array.isArray(body.pagos) ? body.pagos : f.pagos || [])
          .map((p: any) => ({ fecha: p.fecha || '', importe: redondear(p.importe), metodo: p.metodo || '', nota: p.nota || '' }))
          .filter((p: any) => p.importe);
        const pagado = redondear(pagos.reduce((s: number, p: any) => s + p.importe, 0));
        return sr.Factura.update(f.id, { pagos, ...estadoCobro(f, pagado, body.situacion ?? f.estado_cobro) });
      },

      // ── PDF y envío ─────────────────────────────────────────────
      pdf: async () => generarPDF(await factura()),

      enviar: async () => {
        const f = await emitida();
        const to = String(body.to || '').trim();
        if (!EMAIL.test(to)) throw new Aviso('Indica un email válido');
        const { nombre, base64 } = await generarPDF(f);
        const res: any = await base44.asServiceRole.integrations.Core.SendEmail({
          to,
          from_name: f.emisor.nombre,
          template_name: 'Factura',
          category: 'transactional',
          variables: {
            empresa: f.emisor.nombre,
            cliente: f.cliente_fiscal.nombre,
            documento: f.tipo === 'rectificativa' ? 'Factura rectificativa' : 'Factura',
            numero: f.numero,
            fecha: f.fecha.split('-').reverse().join('/'),
            total: `${f.total.toFixed(2).replace('.', ',')} €`,
            contacto: [f.emisor.email, f.emisor.telefono].filter(Boolean).join(' · '),
          },
          attachments: [{ filename: nombre, content: base64 }],
        }).catch((e: any) => ({ success: false, message: e?.response?.data?.message || e?.message }));
        if (res?.success === false) throw new Aviso(`No se pudo enviar el correo. ${res.message || ''}`.trim(), 502);
        return sr.Factura.update(f.id, { enviada_en: new Date().toISOString(), enviada_a: to });
      },

      // ── Ajustes ─────────────────────────────────────────────────
      config: async () => configDe(sr, conEmpresa()),

      config_guardar: async () => {
        const actual = await configDe(sr, conEmpresa());
        const r = body.record || {};
        const serie = String(r.serie || SERIES.serie).trim().toUpperCase();
        const serie_rectificativa = String(r.serie_rectificativa || SERIES.serie_rectificativa).trim().toUpperCase();
        if (![serie, serie_rectificativa].every((s) => /^[A-Z0-9]{1,10}$/.test(s))) throw new Aviso('Las series solo admiten letras y números (máximo 10)');
        if (serie === serie_rectificativa) throw new Aviso('Las rectificativas deben llevar una serie distinta');
        const iban = normalizarNif(r.iban);
        if (iban && !ibanValido(iban)) throw new Aviso('El IBAN no es correcto');
        return sr.FacturacionConfig.update(actual.id, {
          serie, serie_rectificativa, iban,
          pie: String(r.pie || '').trim(),
          inicio_ejercicio: Number(r.inicio_ejercicio) || null,
          inicio_numero: Math.max(0, Math.floor(Number(r.inicio_numero) || 0)),
        });
      },

      // ── Impuestos ───────────────────────────────────────────────
      libros: async () => {
        const ejercicio = Number(body.ejercicio);
        if (!(ejercicio > 2000 && ejercicio < 2100)) throw new Aviso('Ejercicio no válido');
        return libros(sr, conEmpresa(), ejercicio, String(body.periodo || ''));
      },

      // ── Facturas periódicas ─────────────────────────────────────
      periodicas: () => periodicas.listar(sr, conEmpresa()),
      periodica_guardar: () => periodicas.guardar(sr, body.id, body.record || {}, acceso.companyId, acceso.nombre),
      periodica_activar: () => periodicas.activar(sr, body.id, body.activa === true, acceso.companyId),
      periodica_eliminar: () => periodicas.eliminar(sr, body.id, acceso.companyId),
      // El proceso diario (administrador, sin empresa) genera las de todas.
      periodicas_generar: () => periodicas.generar(sr, empresaId || null),
    };

    async function generarPDF(f: any) {
      const empresa = (await sr.Company.filter({ company_id: f.company_id }))[0] || {};
      let { emisor, cliente_fiscal: cliente } = f;
      if (f.status === 'borrador') {
        const c = (await sr.Client.filter({ id: f.client_id }))[0] || {};
        const ficha = (e: any) => ({
          nombre: e.name, nif: normalizarNif(e.cif), direccion: e.address, codigo_postal: e.postal_code,
          ciudad: e.city, provincia: e.province, email: e.email, telefono: e.phone,
        });
        emisor = ficha(empresa);
        cliente = ficha(c);
      }
      return {
        nombre: `${f.status === 'borrador' ? 'Borrador_factura' : f.numero}.pdf`,
        base64: await facturaPDF(f, emisor, cliente, empresa.logo_url),
      };
    }

    const accion = Object.hasOwn(acciones, body.action) ? acciones[body.action] : null;
    if (!accion) return Response.json({ error: 'Acción no válida' }, { status: 400 });
    return Response.json({ data: await accion() });
  } catch (e: any) {
    if (e instanceof Aviso) return Response.json({ error: e.message }, { status: e.status });
    return Response.json({ error: e?.message || 'Error inesperado' }, { status: 500 });
  }
}

/** Dígitos de control del IBAN (módulo 97). */
function ibanValido(iban: string) {
  if (!/^[A-Z]{2}\d{2}[A-Z0-9]{11,30}$/.test(iban)) return false;
  const cifras = (iban.slice(4) + iban.slice(0, 4)).replace(/[A-Z]/g, (l) => String(l.charCodeAt(0) - 55));
  let resto = 0;
  for (const c of cifras) resto = (resto * 10 + Number(c)) % 97;
  return resto === 1;
}