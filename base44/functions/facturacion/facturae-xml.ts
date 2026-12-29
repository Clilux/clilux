import { redondear } from './calculo.ts';

/** Factura en formato Facturae 3.2.2, sin firmar. */

const ESPACIO = 'http://www.facturae.gob.es/formato/Versiones/Facturaev3_2_2.xml';
const FORMAS_PAGO: Record<string, string> = {
  contado: '01', domiciliado: '02', transferencia: '04', pagare: '09', confirming: '13', financiado: '13', tarjeta: '19',
};
const UNIDADES: Record<string, string> = { ud: '01', uds: '01', h: '02', hora: '02', horas: '02', kg: '03', l: '04', m: '25', ml: '25', km: '22', m3: '33' };
const LITERAL_ISP = 'Inversión del sujeto pasivo (artículo 84.Uno.2.º f) de la Ley 37/1992 del IVA)';

/** Texto seguro para XML, recortado al máximo que admite el campo. */
const texto = (v: any, max: number) => [...String(v ?? '')
  // deno-lint-ignore no-control-regex
  .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '').trim()].slice(0, max).join('')
  .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

/** Etiqueta con contenido ya preparado; si no hay contenido no se escribe. */
const el = (nombre: string, contenido: string) => (contenido ? `<${nombre}>${contenido}</${nombre}>` : '');
const eur = (n: any) => redondear(n).toFixed(2);
const importe = (nombre: string, n: any) => el(nombre, `<TotalAmount>${eur(n)}</TotalAmount>`);
/** Hasta 8 decimales, mínimo 2. */
const decimal = (n: any) => (Number(n) || 0).toFixed(8).replace(/0{1,6}$/, '');

export const esPersona = (nif: string) => /^[0-9XYZKLM]/.test(nif);

const direccion = (d: any) => el('AddressInSpain',
  el('Address', texto(d.direccion, 80)) + el('PostCode', texto(d.codigo_postal, 5)) + el('Town', texto(d.ciudad, 50))
  + el('Province', texto(d.provincia, 20)) + el('CountryCode', 'ESP'));

const contacto = (d: any) => el('ContactDetails',
  el('Telephone', texto(String(d.telefono || '').replace(/[^\d+]/g, ''), 15)) + el('ElectronicMail', texto(d.email, 60)));

function parte(d: any, centros = '') {
  const persona = esPersona(d.nif);
  const identificacion = el('TaxIdentification',
    el('PersonTypeCode', persona ? 'F' : 'J') + el('ResidenceTypeCode', 'R') + el('TaxIdentificationNumber', texto(d.nif, 30)));
  if (!persona) {
    return identificacion + centros + el('LegalEntity', el('CorporateName', texto(d.nombre, 80)) + direccion(d) + contacto(d));
  }
  // Autónomo: los dos últimos nombres son los apellidos.
  const p = String(d.nombre).trim().split(/\s+/);
  const corte = p.length > 2 ? p.length - 2 : 1;
  return identificacion + centros + el('Individual',
    el('Name', texto(p.slice(0, corte).join(' '), 40)) + el('FirstSurname', texto(p[corte] || p[0], 40))
    + el('SecondSurname', texto(p[corte + 1], 40)) + direccion(d) + contacto(d));
}

/** Códigos de impuesto de Facturae; 05 = otro. */
const CODIGO_IMPUESTO: Record<string, string> = { IVA: '01', IPSI: '02', IGIC: '03' };

const impuesto = (nombre: string, tipo: number, base: number, cuota: number) => el('Tax',
  el('TaxTypeCode', CODIGO_IMPUESTO[nombre || 'IVA'] || '05') + el('TaxRate', eur(tipo)) + importe('TaxableBase', base) + importe('TaxAmount', cuota));

/** En las rectificativas: mes de la factura original como periodo afectado. */
function rectificacion(f: any) {
  const [a, m] = f.rectifica_fecha.split('-').map(Number);
  const mes = f.rectifica_fecha.slice(0, 7);
  return el('Corrective',
    el('InvoiceNumber', texto(f.rectifica_numero, 20)) + el('ReasonCode', '16') + el('ReasonDescription', 'Base imponible')
    + el('TaxPeriod', el('StartDate', `${mes}-01`) + el('EndDate', `${mes}-${new Date(Date.UTC(a, m, 0)).getUTCDate()}`))
    + el('CorrectionMethod', '02') + el('CorrectionMethodDescription', 'Rectificación por diferencias')
    + el('AdditionalReasonDescription', texto(f.motivo_rectificacion, 2500)) + el('InvoiceIssueDate', f.rectifica_fecha));
}

export function facturaeXML(f: any, emisor: any, cliente: any, d: any) {
  const rectificativa = f.tipo === 'rectificativa';
  const centros = el('AdministrativeCentres', [
    ['01', d.oficina_contable], ['02', d.organo_gestor], ['03', d.unidad_tramitadora], ['04', d.organo_proponente],
  ].filter(([, codigo]) => codigo).map(([rol, codigo]) => el('AdministrativeCentre',
    el('CentreCode', texto(codigo, 10)) + el('RoleTypeCode', rol) + direccion(cliente))).join(''));

  const lineas = f.lineas.map((l: any, i: number) => {
    const coste = redondear(l.cantidad * l.precio_unitario);
    const descuento = redondear(coste - l.total);
    return el('InvoiceLine',
      el('ReceiverContractReference', texto(d.contrato, 20)) + el('ReceiverTransactionReference', texto(d.pedido, 20))
      + el('FileReference', texto(d.expediente, 20)) + el('SequenceNumber', String(i + 1))
      + el('ItemDescription', texto(l.concepto, 2500)) + el('Quantity', String(l.cantidad))
      + el('UnitOfMeasure', UNIDADES[String(l.unidad || 'ud').toLowerCase()] || '05')
      + el('UnitPriceWithoutTax', decimal(l.precio_unitario)) + el('TotalCost', eur(coste))
      + (descuento ? el('DiscountsAndRebates', el('Discount',
        el('DiscountReason', 'Descuento') + el('DiscountRate', decimal(l.descuento)) + el('DiscountAmount', eur(descuento)))) : '')
      + el('GrossAmount', eur(l.total))
      + el('TaxesOutputs', impuesto(l.impuesto, l.iva, l.total, (l.total * l.iva) / 100))
      + (f.regimen === 'exenta' ? el('SpecialTaxableEvent',
        el('SpecialTaxableEventCode', '01') + el('SpecialTaxableEventReason', texto(f.mencion_exencion, 2500))) : '')
      + el('ArticleCode', texto(l.codigo, 20)));
  }).join('');

  const forma = FORMAS_PAGO[f.forma_pago] || '04';
  const pago = rectificativa ? '' : el('PaymentDetails', el('Installment',
    el('InstallmentDueDate', f.fecha_cobro || f.fecha) + el('InstallmentAmount', eur(f.total)) + el('PaymentMeans', forma)
    + (forma === '04' && d.iban ? el('AccountToBeCredited', el('IBAN', texto(d.iban, 34))) : '')));

  const literal = f.regimen === 'isp' ? LITERAL_ISP : f.regimen === 'exenta' ? f.mencion_exencion : '';

  return `<?xml version="1.0" encoding="UTF-8"?>\n<fe:Facturae xmlns:ds="http://www.w3.org/2000/09/xmldsig#" xmlns:fe="${ESPACIO}">`
    + el('FileHeader',
      el('SchemaVersion', '3.2.2') + el('Modality', 'I') + el('InvoiceIssuerType', 'EM')
      + el('Batch', el('BatchIdentifier', texto(`${emisor.nif}${f.numero}`, 70)) + el('InvoicesCount', '1')
        + importe('TotalInvoicesAmount', f.total) + importe('TotalOutstandingAmount', f.total)
        + importe('TotalExecutableAmount', f.total) + el('InvoiceCurrencyCode', 'EUR')))
    + el('Parties', el('SellerParty', parte(emisor)) + el('BuyerParty', parte(cliente, centros)))
    + el('Invoices', el('Invoice',
      el('InvoiceHeader',
        el('InvoiceNumber', texto(f.numero, 20)) + el('InvoiceDocumentType', 'FC')
        + el('InvoiceClass', rectificativa ? 'OR' : 'OO') + (rectificativa ? rectificacion(f) : ''))
      + el('InvoiceIssueData',
        el('IssueDate', f.fecha) + el('OperationDate', f.fecha_operacion || '') + el('InvoiceCurrencyCode', 'EUR')
        + el('TaxCurrencyCode', 'EUR') + el('LanguageName', 'es')
        + el('ReceiverTransactionReference', texto(d.pedido, 20)) + el('FileReference', texto(d.expediente, 20))
        + el('ReceiverContractReference', texto(d.contrato, 20)))
      + el('TaxesOutputs', f.desglose_iva.map((i: any) => impuesto(i.impuesto, i.tipo, i.base, i.cuota)).join(''))
      + el('InvoiceTotals',
        el('TotalGrossAmount', eur(f.subtotal)) + el('TotalGrossAmountBeforeTaxes', eur(f.subtotal))
        + el('TotalTaxOutputs', eur(f.cuota_iva)) + el('TotalTaxesWithheld', '0.00') + el('InvoiceTotal', eur(f.total))
        + el('TotalOutstandingAmount', eur(f.total)) + el('TotalExecutableAmount', eur(f.total)))
      + el('Items', lineas)
      + pago
      + el('LegalLiterals', el('LegalReference', texto(literal, 250)))
      + el('AdditionalData', el('InvoiceAdditionalInformation', texto(f.observaciones, 2500)))))
    + '</fe:Facturae>';
}