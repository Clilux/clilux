import { ibanValido, normalizarNif } from './calculo.ts';
import { Aviso, configDe } from './emision.ts';
import { esPersona, facturaeXML } from './facturae-xml.ts';

/** Factura digital para FACe: qué datos faltan y generación del archivo. */

const DIR3 = /^(?=.{9}$)[A-Z]{1,2}\d{7,8}$/;
const CODIGOS: Record<string, string> = {
  oficina_contable: 'la oficina contable',
  organo_gestor: 'el órgano gestor',
  unidad_tramitadora: 'la unidad tramitadora',
  organo_proponente: 'el órgano proponente',
};
const REFERENCIAS: Record<string, string> = { expediente: 'expediente', contrato: 'contrato', pedido: 'pedido' };
const DIRECCION: Record<string, string> = {
  direccion: 'dirección', codigo_postal: 'código postal', ciudad: 'localidad', provincia: 'provincia',
};

const limpio = (v: any) => String(v ?? '').trim();
const valido = (campo: string, v: any) => (campo === 'codigo_postal' ? /^\d{5}$/.test(limpio(v)) : !!limpio(v));
/** Campos de la dirección que la factura emitida no lleva. */
const faltan = (fiscal: any) => Object.keys(DIRECCION).filter((c) => !valido(c, fiscal?.[c]));
const deFicha = (e: any) => ({ direccion: e?.address, codigo_postal: e?.postal_code, ciudad: e?.city, provincia: e?.province });

/** Lo que hay que preguntar, ya relleno con lo que se conoce. */
export async function datosFacturae(sr: any, f: any) {
  const ultimo = (q: any) => sr.FacturaElectronica.filter(q, '-updated_date', 1).then((r: any[]) => r[0]?.datos);
  const [propio, delCliente, deEmpresa, empresa, cliente, config] = await Promise.all([
    ultimo({ factura_id: f.id }),
    ultimo({ company_id: f.company_id, client_id: f.client_id }),
    ultimo({ company_id: f.company_id }),
    sr.Company.filter({ company_id: f.company_id }).then((r: any[]) => r[0]),
    sr.Client.filter({ id: f.client_id }).then((r: any[]) => r[0]),
    configDe(sr, f.company_id),
  ]);
  const completar = (fiscal: any, ...fuentes: any[]) => Object.fromEntries(faltan(fiscal)
    .map((c) => [c, limpio(fuentes.find((o) => valido(c, o?.[c]))?.[c])]));

  const datos: any = {
    emisor: completar(f.emisor, propio?.emisor, deFicha(empresa), deEmpresa?.emisor),
    cliente: completar(f.cliente_fiscal, propio?.cliente, deFicha(cliente), delCliente?.cliente),
  };
  for (const c of Object.keys(CODIGOS)) datos[c] = (propio || delCliente)?.[c] || '';
  for (const c of Object.keys(REFERENCIAS)) datos[c] = propio?.[c] || '';
  if (!f.iban && f.forma_pago === 'transferencia' && f.tipo !== 'rectificativa') datos.iban = propio?.iban || config.iban || '';
  return datos;
}

/** Comprueba los datos, los guarda para la próxima vez y devuelve el archivo. */
export async function generarFacturae(sr: any, f: any, entrada: any, nombre: string) {
  if (esPersona(f.cliente_fiscal.nif)) {
    throw new Aviso('FACe solo admite facturas a administraciones públicas, y el NIF de este cliente es de un particular.');
  }
  const datos: any = {};
  for (const [c, etiqueta] of Object.entries(CODIGOS)) {
    datos[c] = normalizarNif(entrada[c]);
    if (!datos[c] && c === 'organo_proponente') continue;
    if (!DIR3.test(datos[c])) throw new Aviso(`Revisa el código de ${etiqueta}: son 9 caracteres, por ejemplo L01410917.`);
  }
  for (const [c, etiqueta] of Object.entries(REFERENCIAS)) {
    datos[c] = limpio(entrada[c]);
    if (datos[c].length > 20) throw new Aviso(`El número de ${etiqueta} admite 20 caracteres como máximo.`);
  }
  const direccion = (fiscal: any, puesto: any, quien: string) => Object.fromEntries(faltan(fiscal).map((c) => {
    if (!valido(c, puesto?.[c])) throw new Aviso(`Indica ${c === 'codigo_postal' ? 'un código postal de 5 cifras' : `la ${DIRECCION[c]}`} ${quien}.`);
    return [c, limpio(puesto[c])];
  }));
  datos.emisor = direccion(f.emisor, entrada.emisor, 'de tu empresa');
  datos.cliente = direccion(f.cliente_fiscal, entrada.cliente, 'del cliente');
  datos.iban = f.iban ? '' : normalizarNif(entrada.iban);
  if (datos.iban && !ibanValido(datos.iban)) throw new Aviso('El IBAN no es correcto');

  const xml = facturaeXML(f, { ...f.emisor, ...datos.emisor }, { ...f.cliente_fiscal, ...datos.cliente }, { ...datos, iban: f.iban || datos.iban });

  const registro = { factura_id: f.id, client_id: f.client_id, company_id: f.company_id, datos, generada_por: nombre };
  const previo = (await sr.FacturaElectronica.filter({ factura_id: f.id }))[0];
  if (previo) await sr.FacturaElectronica.update(previo.id, registro);
  else await sr.FacturaElectronica.create(registro);
  return { nombre: `${f.numero.replace(/\//g, '-')}.xml`, xml };
}