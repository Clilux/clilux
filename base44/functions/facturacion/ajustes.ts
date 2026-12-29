import { PREFIJOS, numeracionDe } from '../../shared/numeracion.ts';
import { IVA_GENERAL, ibanValido, mismoImpuesto, normalizarNif } from './calculo.ts';
import { Aviso, SERIES, configDe, cuentasDe } from './emision.ts';

/** Configuración del ERP: numeración, impuestos, cuentas de cobro y pie de factura. */

const OFICIALES = ['IVA', 'IGIC', 'IPSI'];
const limpio = (v: any) => String(v || '').trim();

async function empresaDe(sr: any, companyId: string) {
  const empresa = (await sr.Company.filter({ company_id: companyId }))[0];
  if (!empresa) throw new Aviso('No se encuentra la ficha de tu empresa');
  return empresa;
}

export async function leerAjustes(sr: any, companyId: string) {
  const [config, empresa] = await Promise.all([configDe(sr, companyId), empresaDe(sr, companyId)]);
  const { separador, ...prefijos } = numeracionDe(empresa);
  return {
    separador,
    prefijos: { factura: config.serie, rectificativa: config.serie_rectificativa, ...prefijos },
    inicio_ejercicio: config.inicio_ejercicio || null,
    inicio_numero: config.inicio_numero || 0,
    impuestos: empresa.impuestos || [],
    cuentas: cuentasDe(config),
    iban: config.iban || '',
    pie: config.pie || '',
  };
}

function leerImpuestos(entrada: any) {
  const lista: { nombre: string; porcentaje: number }[] = [];
  for (const i of Array.isArray(entrada) ? entrada : []) {
    const escrito = limpio(i?.nombre);
    if (!escrito && !i?.porcentaje) continue;
    const nombre = OFICIALES.includes(escrito.toUpperCase()) ? escrito.toUpperCase() : escrito;
    const porcentaje = Number(i.porcentaje);
    if (!nombre || nombre.length > 12) throw new Aviso('Cada impuesto necesita un nombre de 12 letras como máximo');
    if (!(porcentaje > 0 && porcentaje <= 100)) throw new Aviso(`Indica un porcentaje mayor que 0 para ${nombre}`);
    const nuevo = { nombre, porcentaje };
    if ([...IVA_GENERAL, ...lista].some((x) => mismoImpuesto(x, nuevo))) throw new Aviso(`${nombre} al ${porcentaje} % ya está en la lista`);
    lista.push(nuevo);
  }
  return lista;
}

function leerCuentas(entrada: any) {
  const filas = (Array.isArray(entrada) ? entrada : [])
    .map((c: any) => ({ nombre: limpio(c?.nombre), iban: normalizarNif(c?.iban), predeterminada: c?.predeterminada === true }))
    .filter((c) => c.nombre || c.iban);
  for (const c of filas) {
    if (!c.nombre) throw new Aviso('Pon un nombre a cada cuenta, por ejemplo el del banco');
    if (!ibanValido(c.iban)) throw new Aviso(`El IBAN de ${c.nombre} no es correcto`);
  }
  if (new Set(filas.map((c) => c.iban)).size !== filas.length) throw new Aviso('Hay una cuenta repetida');
  return {
    cuentas: filas.map(({ nombre, iban }) => ({ nombre, iban })),
    iban: (filas.find((c) => c.predeterminada) || filas[0])?.iban || '',
  };
}

export async function guardarAjustes(sr: any, companyId: string, r: any) {
  const [config, empresa] = await Promise.all([configDe(sr, companyId), empresaDe(sr, companyId)]);
  const prefijo = (tipo: string, defecto: string) => {
    const p = limpio(r.prefijos?.[tipo]).toUpperCase() || defecto;
    if (!/^[A-Z0-9]{1,10}$/.test(p)) throw new Aviso('Los prefijos solo admiten letras sin tilde y números (máximo 10)');
    return p;
  };
  const serie = prefijo('factura', SERIES.serie);
  const serie_rectificativa = prefijo('rectificativa', SERIES.serie_rectificativa);
  if (serie === serie_rectificativa) throw new Aviso('Las rectificativas deben llevar un prefijo distinto al de las facturas');
  const numeracion = {
    separador: r.separador === '/' ? '/' : '-',
    ...Object.fromEntries(Object.entries(PREFIJOS).map(([tipo, p]) => [tipo, prefijo(tipo, p)])),
  };
  const impuestos = leerImpuestos(r.impuestos);
  const cuentas = leerCuentas(r.cuentas);

  await sr.FacturacionConfig.update(config.id, {
    serie, serie_rectificativa, ...cuentas,
    pie: limpio(r.pie),
    inicio_ejercicio: Number(r.inicio_ejercicio) || null,
    inicio_numero: Math.max(0, Math.floor(Number(r.inicio_numero) || 0)),
  });
  await sr.Company.update(empresa.id, { numeracion, impuestos });
  return leerAjustes(sr, companyId);
}