import { ahoraMadrid, calcular, impuestosValidos } from './calculo.ts';
import { Aviso, configDe, emitir, enExclusiva } from './emision.ts';

/** Facturas periódicas: cuotas que se preparan solas en su fecha. */

const MESES_DE: Record<string, number> = { mensual: 1, trimestral: 3, semestral: 6, anual: 12 };
const NOMBRE_MES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
const FECHA = /^\d{4}-\d{2}-\d{2}$/;
const LIMITE_MS = 200000; // margen antes del corte de la función; el resto sale en la siguiente pasada

const hoyMadrid = () => ahoraMadrid().slice(0, 10);
const legible = (f: string) => f.split('-').reverse().join('/');

function sumarDias(fecha: string, dias: number) {
  const d = new Date(`${fecha}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + dias);
  return d.toISOString().slice(0, 10);
}

/** Siguiente cuota. El día 31 cae en el último día de los meses más cortos. */
export function siguienteFecha(fecha: string, frecuencia: string, dia: number) {
  const [a, m] = fecha.split('-').map(Number);
  const total = a * 12 + (m - 1) + MESES_DE[frecuencia];
  const anio = Math.floor(total / 12);
  const mes = total % 12;
  const ultimo = new Date(Date.UTC(anio, mes + 1, 0)).getUTCDate();
  return `${anio}-${String(mes + 1).padStart(2, '0')}-${String(Math.min(dia, ultimo)).padStart(2, '0')}`;
}

function desdeHoy(fecha: string, frecuencia: string, dia: number) {
  let f = fecha;
  while (f < hoyMadrid()) f = siguienteFecha(f, frecuencia, dia);
  return f;
}

const conPeriodo = (texto: string, fecha: string) => {
  const mes = Number(fecha.slice(5, 7));
  return texto
    .replace(/\{mes\}/gi, NOMBRE_MES[mes - 1])
    .replace(/\{trimestre\}/gi, `${Math.ceil(mes / 3)}º trimestre`)
    .replace(/\{año\}/gi, fecha.slice(0, 4));
};

async function buscar(sr: any, id: string, companyId: string | null) {
  const p = id ? (await sr.FacturaPeriodica.filter({ id }))[0] : null;
  if (!p || (companyId && p.company_id !== companyId)) throw new Aviso('Factura periódica no encontrada', 404);
  return p;
}

/** Periódicas de la empresa y contratos de mantenimiento que aún no tienen la suya. */
export async function listar(sr: any, companyId: string) {
  const [periodicas, contratos, clientes] = await Promise.all([
    sr.FacturaPeriodica.filter({ company_id: companyId }, 'proxima_fecha', 2000),
    sr.Contrato.filter({ tipo_contrato: 'mantenimiento' }, '-created_date', 2000),
    sr.Client.filter({ company_id: companyId }, 'name', 5000),
  ]);
  const activos = new Map(clientes.filter((c: any) => c.status !== 'inactive').map((c: any) => [c.id, c]));
  const usados = new Set(periodicas.map((p: any) => p.contrato_id).filter(Boolean));
  const hoy = hoyMadrid();

  const propuestas = contratos.flatMap((c: any) => {
    const frecuencia = c.forma_pago;
    const caducado = c.fecha_fin && c.fecha_fin < hoy && c.renovacion_automatica === 'no';
    const cuota = Number(c.form_data?.precio_mensual) || Math.round((Number(c.precio_anual) || 0) * MESES_DE[frecuencia] / 12 * 100) / 100;
    if (usados.has(c.id) || !activos.has(c.cliente_id) || caducado || !MESES_DE[frecuencia] || !cuota) return [];
    const inicio = FECHA.test(c.fecha_inicio || '') ? c.fecha_inicio : hoy;
    const proxima_fecha = desdeHoy(inicio, frecuencia, Number(inicio.slice(8)));
    if (c.renovacion_automatica === 'no' && c.fecha_fin && proxima_fecha > c.fecha_fin) return [];
    const periodo = frecuencia === 'mensual' ? '{mes} {año}' : frecuencia === 'trimestral' ? '{trimestre} {año}' : '{año}';
    return [{
      client_id: c.cliente_id,
      cliente_nombre: (activos.get(c.cliente_id) as any).name,
      frecuencia,
      proxima_fecha,
      fecha_fin: c.renovacion_automatica === 'no' ? c.fecha_fin || '' : '',
      contrato_id: c.id,
      contrato_numero: c.numero_contrato,
      lineas: [{ concepto: `Cuota ${frecuencia} de mantenimiento, contrato ${c.numero_contrato} (${periodo})`, unidad: 'ud', cantidad: 1, precio_unitario: cuota, descuento: 0, iva: 21 }],
    }];
  });
  return { periodicas, propuestas, hoy };
}

export async function guardar(sr: any, id: string, r: any, companyId: string | null, autor: string) {
  const previa = id ? await buscar(sr, id, companyId) : null;
  const cliente = r.client_id ? (await sr.Client.filter({ id: r.client_id }))[0] : null;
  if (!cliente?.company_id || (companyId && cliente.company_id !== companyId)) throw new Aviso('Selecciona un cliente de tu empresa');
  if (!MESES_DE[r.frecuencia]) throw new Aviso('Elige cada cuánto se factura');
  if (!FECHA.test(r.proxima_fecha || '')) throw new Aviso('Indica la fecha de la próxima factura');
  const cambiaFecha = previa?.proxima_fecha !== r.proxima_fecha;
  if (cambiaFecha && r.proxima_fecha < hoyMadrid()) throw new Aviso('La próxima factura no puede tener una fecha pasada');
  const fecha_fin = FECHA.test(r.fecha_fin || '') ? r.fecha_fin : null;
  if (fecha_fin && fecha_fin < r.proxima_fecha) throw new Aviso('La fecha de fin es anterior a la próxima factura');

  const regimen = ['isp', 'exenta'].includes(r.regimen) ? r.regimen : 'general';
  const c = calcular(r.lineas, regimen);
  if (!(c.total > 0)) throw new Aviso('Añade al menos una línea con concepto e importe');
  const empresa = (await sr.Company.filter({ company_id: cliente.company_id }))[0];
  if (regimen === 'general' && !impuestosValidos(c.lineas, empresa)) throw new Aviso('Revisa el impuesto de las líneas');
  const mencion_exencion = String(r.mencion_exencion || '').trim();
  if (regimen === 'exenta' && !mencion_exencion) throw new Aviso('Indica el motivo legal de la exención de IVA');

  const datos: any = {
    client_id: cliente.id,
    cliente_nombre: cliente.name,
    frecuencia: r.frecuencia,
    proxima_fecha: r.proxima_fecha,
    dia: cambiaFecha ? Number(r.proxima_fecha.slice(8)) : previa.dia,
    fecha_fin,
    modo: r.modo === 'emitir' ? 'emitir' : 'borrador',
    regimen,
    mencion_exencion,
    forma_pago: r.forma_pago || 'transferencia',
    dias_vencimiento: Math.max(0, Math.floor(Number(r.dias_vencimiento) || 0)),
    lineas: c.lineas,
    total: c.total,
    observaciones: r.observaciones || '',
    ultimo_error: '',
  };
  if (previa) return sr.FacturaPeriodica.update(previa.id, datos);

  if (r.contrato_id) {
    const contrato = (await sr.Contrato.filter({ id: r.contrato_id }))[0];
    if (contrato?.cliente_id !== cliente.id) throw new Aviso('El contrato no es de este cliente');
    if ((await sr.FacturaPeriodica.filter({ contrato_id: r.contrato_id }))[0]) throw new Aviso('Este contrato ya tiene su factura periódica', 409);
    datos.contrato_id = contrato.id;
    datos.contrato_numero = contrato.numero_contrato;
  }
  return sr.FacturaPeriodica.create({ ...datos, activa: true, company_id: cliente.company_id, created_by_name: autor });
}

/** Pausar o reanudar. Al reanudar se saltan las cuotas del tiempo en pausa. */
export async function activar(sr: any, id: string, activa: boolean, companyId: string | null) {
  const p = await buscar(sr, id, companyId);
  if (!activa) return sr.FacturaPeriodica.update(p.id, { activa: false });
  const proxima_fecha = desdeHoy(p.proxima_fecha, p.frecuencia, p.dia);
  if (p.fecha_fin && proxima_fecha > p.fecha_fin) throw new Aviso('Ya ha terminado. Cambia la fecha de fin para reanudarla.');
  return sr.FacturaPeriodica.update(p.id, { activa: true, proxima_fecha, ultimo_error: '' });
}

export async function eliminar(sr: any, id: string, companyId: string | null) {
  const p = await buscar(sr, id, companyId);
  await sr.FacturaPeriodica.delete(p.id);
  return { ok: true };
}

/** Crea el borrador de la cuota que toca y pasa a la siguiente, sin duplicar aunque se llame dos veces. */
async function crearCuota(sr: any, id: string) {
  const inicial = (await sr.FacturaPeriodica.filter({ id }))[0];
  const config = await configDe(sr, inicial.company_id);
  return enExclusiva(sr, config.id, async () => {
    const p = (await sr.FacturaPeriodica.filter({ id }))[0];
    const hoy = hoyMadrid();
    if (!p?.activa || p.proxima_fecha > hoy) return null;
    const cliente = (await sr.Client.filter({ id: p.client_id }))[0];
    if (!cliente || cliente.status === 'inactive') throw new Aviso(cliente ? 'El cliente está inactivo' : 'El cliente ya no existe');

    const cuota = p.proxima_fecha;
    const origen_numero = `cuota del ${legible(cuota)}`;
    let factura = (await sr.Factura.filter({ company_id: p.company_id, origen_id: p.id, origen_numero }))[0];
    if (!factura) {
      factura = await sr.Factura.create({
        ...calcular(p.lineas.map((l: any) => ({ ...l, concepto: conPeriodo(l.concepto, cuota) })), p.regimen),
        tipo: 'ordinaria',
        status: 'borrador',
        estado_cobro: 'pendiente',
        numero: '',
        client_id: cliente.id,
        cliente_nombre: cliente.name,
        client_email: cliente.email || '',
        fecha: hoy,
        fecha_cobro: sumarDias(hoy, p.dias_vencimiento),
        forma_pago: p.forma_pago,
        regimen: p.regimen,
        mencion_exencion: p.mencion_exencion || '',
        observaciones: conPeriodo(p.observaciones || '', cuota),
        origen_tipo: 'periodica',
        origen_id: p.id,
        origen_numero,
        company_id: p.company_id,
        created_by_name: 'Factura periódica',
      });
    }
    const proxima_fecha = siguienteFecha(cuota, p.frecuencia, p.dia);
    await sr.FacturaPeriodica.update(p.id, {
      proxima_fecha,
      ultima_generada: cuota,
      ultimo_error: '',
      activa: !(p.fecha_fin && proxima_fecha > p.fecha_fin),
    });
    return { factura, modo: p.modo };
  });
}

async function avisar(sr: any, companyId: string, r: any) {
  const partes = [
    r.borradores && `${r.borradores} en borrador para revisar`,
    r.emitidas && `${r.emitidas} emitida${r.emitidas !== 1 ? 's' : ''}`,
    ...r.errores,
  ].filter(Boolean);
  if (!partes.length) return;
  const gerentes = (await sr.Technician.filter({ company_id: companyId })).filter((t: any) => t.is_admin && t.status !== 'inactive' && t.email);
  for (const g of gerentes) {
    await sr.Notificacion.create({
      recipient_email: g.email.trim().toLowerCase(),
      recipient_type: 'gerente',
      company_id: companyId,
      tipo: 'factura_periodica',
      titulo: r.errores.length ? 'Facturas periódicas: hay algo que revisar' : 'Facturas periódicas preparadas',
      mensaje: partes.join('. '),
      link: r.borradores || r.emitidas ? '/ErpFacturas' : '/ErpPeriodicas',
      leida: false,
    });
  }
}

/** Genera todas las cuotas vencidas de una empresa (o de todas si companyId es null). */
export async function generar(sr: any, companyId: string | null) {
  const limite = Date.now() + LIMITE_MS;
  const pendientes = await sr.FacturaPeriodica.filter(
    { activa: true, proxima_fecha: { $lte: hoyMadrid() }, ...(companyId ? { company_id: companyId } : {}) }, 'proxima_fecha', 1000);
  const porEmpresa: Record<string, any> = {};

  for (const p of pendientes) {
    const r = (porEmpresa[p.company_id] ||= { borradores: 0, emitidas: 0, errores: [] });
    const fallo = async (mensaje: string) => {
      // El mismo error no se vuelve a avisar en cada pasada.
      if (p.ultimo_error !== mensaje) r.errores.push(`${p.cliente_nombre}: ${mensaje}`);
      await sr.FacturaPeriodica.update(p.id, { ultimo_error: mensaje });
    };
    try {
      while (Date.now() < limite) {
        const cuota = await crearCuota(sr, p.id);
        if (!cuota) break;
        if (cuota.modo !== 'emitir' || cuota.factura.status !== 'borrador') { r.borradores++; continue; }
        try {
          await emitir(sr, cuota.factura.id, p.company_id);
          r.emitidas++;
        } catch (e: any) {
          r.borradores++;
          await fallo(`Se quedó en borrador. ${e.message}`);
        }
      }
    } catch (e: any) {
      await fallo(e.message);
    }
    if (Date.now() >= limite) break;
  }

  const total = { borradores: 0, emitidas: 0, errores: 0 };
  for (const [empresa, r] of Object.entries(porEmpresa)) {
    await avisar(sr, empresa, r);
    total.borradores += r.borradores;
    total.emitidas += r.emitidas;
    total.errores += r.errores.length;
  }
  return total;
}