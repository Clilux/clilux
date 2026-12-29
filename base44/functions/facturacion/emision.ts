import { numeracionDe } from '../../shared/numeracion.ts';
import { ahoraMadrid, calcularHuella, calcular, impuestosValidos, normalizarNif, redondear } from './calculo.ts';

/** Error con mensaje para el usuario. */
export class Aviso extends Error {
  status: number;
  constructor(mensaje: string, status = 400) { super(mensaje); this.status = status; }
}

export const SERIES = { serie: 'FRA', serie_rectificativa: 'REC' };

export async function configDe(sr: any, companyId: string) {
  // Siempre la más antigua: si dos procesos la crean a la vez, ambos acaban usando la misma.
  const leer = async () => (await sr.FacturacionConfig.filter({ company_id: companyId }, 'created_date', 1))[0];
  const guardada = await leer();
  if (guardada) return guardada;
  await sr.FacturacionConfig.create({ company_id: companyId, ...SERIES, bloqueo_hasta: 0 });
  return leer();
}

/** Cuentas de cobro que se pueden elegir al facturar. */
export const cuentasDe = (config: any) =>
  (config.cuentas?.length ? config.cuentas : config.iban ? [{ nombre: 'Cuenta principal', iban: config.iban }] : []);

/** Solo una emisión a la vez por empresa: así no se repiten ni saltan números. */
export async function enExclusiva(sr: any, configId: string, tarea: () => Promise<any>) {
  let hasta = 0;
  for (let i = 0; i < 20 && !hasta; i++) {
    const intento = Date.now() + 60000 + Math.floor(Math.random() * 1000);
    await sr.FacturacionConfig.updateMany({ id: configId, bloqueo_hasta: { $lt: Date.now() } }, { $set: { bloqueo_hasta: intento } });
    const actual = (await sr.FacturacionConfig.filter({ id: configId }))[0];
    if (actual?.bloqueo_hasta === intento) hasta = intento;
    else await new Promise((r) => setTimeout(r, 300 + Math.random() * 300));
  }
  if (!hasta) throw new Aviso('Se está emitiendo otra factura. Inténtalo de nuevo en unos segundos.', 409);
  try {
    return await tarea();
  } finally {
    await sr.FacturacionConfig.updateMany({ id: configId, bloqueo_hasta: hasta }, { $set: { bloqueo_hasta: 0 } });
  }
}

const datosFiscales = (e: any) => ({
  nombre: e.name || '',
  nif: normalizarNif(e.cif),
  direccion: e.address || '',
  codigo_postal: e.postal_code || '',
  ciudad: e.city || '',
  provincia: e.province || '',
  email: e.email || '',
  telefono: e.phone || '',
});

function exigirDatos(d: any, quien: string) {
  const faltan = [!d.nombre && 'nombre', d.nif.length < 8 && 'NIF válido', !d.direccion && 'dirección'].filter(Boolean);
  if (faltan.length) throw new Aviso(`Para emitir falta en la ficha ${quien}: ${faltan.join(', ')}.`);
}

/** Estado de cobro a partir de los pagos y de lo que se haya abonado. */
export function estadoCobro(f: any, pagado: number, situacion = f.estado_cobro) {
  const neto = redondear((Number(f.total) || 0) + (Number(f.importe_rectificado) || 0));
  const saldada = pagado >= neto;
  const estado_cobro = saldada ? 'cobrada'
    : ['aplazado', 'impagada'].includes(situacion) ? situacion
    : pagado > 0 ? 'parcial' : 'pendiente';
  return { importe_cobrado: pagado, estado_cobro, status: saldada ? 'pagada' : 'emitida' };
}

/** Pasa un borrador a factura definitiva: numera, fija los datos fiscales y la encadena. */
export async function emitir(sr: any, id: string, companyId: string) {
  const config = await configDe(sr, companyId);
  return enExclusiva(sr, config.id, async () => {
    const f = (await sr.Factura.filter({ id }))[0];
    if (f?.status !== 'borrador') throw new Aviso('Esta factura ya está emitida', 409);

    const [cliente, empresa] = await Promise.all([
      sr.Client.filter({ id: f.client_id }).then((r: any[]) => r[0]),
      sr.Company.filter({ company_id: companyId }).then((r: any[]) => r[0]),
    ]);
    if (!cliente) throw new Aviso('El cliente de la factura ya no existe');
    if (!empresa) throw new Aviso('No se encuentra la ficha de tu empresa');
    const emisor = datosFiscales(empresa);
    const cliente_fiscal = datosFiscales(cliente);
    exigirDatos(emisor, 'de tu empresa');
    exigirDatos(cliente_fiscal, `del cliente ${cliente.name || ''}`.trim());

    const c = calcular(f.lineas, f.regimen, f.iva);
    if (!c.lineas.length || !c.total) throw new Aviso('La factura no tiene importe');
    if (f.regimen === 'exenta' && !String(f.mencion_exencion || '').trim()) {
      throw new Aviso('Indica el motivo legal de la exención de IVA');
    }

    const momento = ahoraMadrid();
    if (f.fecha > momento.slice(0, 10)) throw new Aviso('La fecha de la factura no puede ser futura');

    const rectificativa = f.tipo === 'rectificativa';
    let original: any = null;
    if (rectificativa) {
      original = (await sr.Factura.filter({ id: f.rectifica_id }))[0];
      if (!original) throw new Aviso('No se encuentra la factura que se rectifica');
      if (f.fecha < original.fecha) throw new Aviso('La rectificativa no puede ser anterior a la factura original');
      if (redondear(original.total + (original.importe_rectificado || 0) + c.total) < 0) {
        throw new Aviso('El abono supera el importe de la factura original');
      }
    }
    // Una rectificativa puede llevar los impuestos de su original aunque ya no estén en la configuración.
    const deOriginal = (original?.desglose_iva || []).map((d: any) => ({ nombre: d.impuesto || 'IVA', porcentaje: d.tipo }));
    if (f.regimen === 'general' && !impuestosValidos(c.lineas, empresa, deOriginal)) {
      throw new Aviso('Revisa el impuesto de las líneas: solo se admite IVA al 21, 10 o 4 % y los que añadas en la configuración del ERP. Para operaciones sin IVA elige el tipo de operación que corresponda.');
    }
    if (!rectificativa && f.iban && !cuentasDe(config).some((x: any) => x.iban === f.iban)) {
      throw new Aviso('La cuenta de cobro elegida ya no está en la configuración del ERP. Edita la factura y elige otra.');
    }

    const serie = rectificativa ? config.serie_rectificativa : config.serie;
    const ejercicio = Number(f.fecha.slice(0, 4));
    const [ultima, previa] = await Promise.all([
      sr.Factura.filter({ company_id: companyId, serie, ejercicio }, '-secuencia', 1).then((r: any[]) => r[0]),
      sr.Factura.filter({ company_id: companyId, orden_registro: { $gt: 0 } }, '-orden_registro', 1).then((r: any[]) => r[0]),
    ]);
    if (ultima && f.fecha < ultima.fecha) {
      throw new Aviso(`La fecha no puede ser anterior a la última factura emitida (${ultima.numero}, ${ultima.fecha.split('-').reverse().join('/')})`);
    }
    const inicio = !rectificativa && Number(config.inicio_ejercicio) === ejercicio ? Number(config.inicio_numero) || 0 : 0;
    const secuencia = Math.max(ultima?.secuencia || 0, inicio) + 1;
    const numero = [serie, ejercicio, String(secuencia).padStart(3, '0')].join(numeracionDe(empresa).separador);
    const tipo_fiscal = rectificativa ? (f.motivo_tipo === 'devolucion' ? 'R1' : 'R4') : 'F1';
    const huella_anterior = previa?.huella || '';

    const emitida = await sr.Factura.update(id, {
      ...c,
      numero, serie, ejercicio, secuencia, tipo_fiscal, emisor, cliente_fiscal,
      cliente_nombre: cliente_fiscal.nombre,
      client_email: cliente_fiscal.email,
      iban: f.iban || config.iban || '',
      pie: config.pie || '',
      orden_registro: (previa?.orden_registro || 0) + 1,
      emitida_en: momento,
      huella_anterior,
      huella: await calcularHuella({
        nif: emisor.nif, numero, fecha: f.fecha, tipo: tipo_fiscal, cuota: c.cuota_iva, total: c.total, anterior: huella_anterior, momento,
      }),
      importe_cobrado: 0,
      importe_rectificado: 0,
      pagos: [],
      estado_cobro: rectificativa ? 'cobrada' : 'pendiente',
      status: rectificativa ? 'pagada' : 'emitida',
    });

    if (original) {
      const abonos = await sr.Factura.filter({ company_id: companyId, rectifica_id: original.id, orden_registro: { $gt: 0 } });
      const importe_rectificado = redondear(abonos.reduce((s: number, a: any) => s + a.total, 0));
      await sr.Factura.update(original.id, {
        importe_rectificado,
        ...estadoCobro({ ...original, importe_rectificado }, original.importe_cobrado || 0),
      });
    }
    return emitida;
  });
}