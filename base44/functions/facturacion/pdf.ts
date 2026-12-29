import { jsPDF } from 'npm:jspdf@4.0.0';
import {
  FIN, LIMITE, M, NARANJA, cabeceraTabla, cargarImagen, datos, dibujarPagina, importe, linea,
  nuevaPagina, opacidad, partir, pies, texto, titulo, totales,
} from './membrete.ts';

const fecha = (f: any) => (f ? String(f).slice(0, 10).split('-').reverse().join('/') : '');
const numero = (n: any) => String(Number(n) || 0).replace('.', ',');

const FORMAS: Record<string, string> = {
  contado: 'Contado', transferencia: 'Transferencia bancaria', tarjeta: 'Tarjeta', domiciliado: 'Domiciliación bancaria',
  confirming: 'Confirming', pagare: 'Pagaré', financiado: 'Financiado',
};

const localidad = (d: any) => [d.codigo_postal, d.ciudad, d.provincia !== d.ciudad && d.provincia].filter(Boolean).join(', ');

const COL = { uds: 128, precio: 148, dto: 163, iva: 177 };
const COLUMNAS: [string, number][] = [
  ['UDS.', COL.uds], ['PRECIO', COL.precio], ['DTO.', COL.dto], ['IVA', COL.iva], ['SUBTOTAL', FIN],
];

/**
 * Factura en PDF (A4). Los borradores salen marcados y sin número.
 * Los datos fiscales son los guardados al emitir; de la ficha de empresa solo
 * salen el logo, el fondo y los textos del membrete.
 */
export async function facturaPDF(f: any, emisor: any, cliente: any, empresa: any) {
  const doc: any = new jsPDF({ unit: 'mm', format: 'a4' });
  const borrador = f.status === 'borrador';
  const rectificativa = f.tipo === 'rectificativa';
  const [logo, fondo] = await Promise.all([
    cargarImagen(doc, empresa.logo_url), cargarImagen(doc, empresa.fondo_documentos_url),
  ]);
  const membrete = {
    logo,
    fondo,
    empresa: {
      nombre: emisor.nombre || '', cif: emisor.nif ? `NIF: ${emisor.nif}` : '', direccion: emisor.direccion, localidad: localidad(emisor),
      acreditacion: empresa.acreditacion, email: emisor.email, web: empresa.web, telefono: emisor.telefono,
    },
  };
  dibujarPagina(doc, membrete);

  const conIban = !rectificativa && f.forma_pago === 'transferencia' && f.iban;
  let y = titulo(doc, rectificativa ? 'FACTURA RECTIFICATIVA' : 'FACTURA', borrador ? 'BORRADOR' : f.numero);
  y = datos(doc, y, 'DATOS DE LA FACTURA', [
    ['Número', borrador ? 'Borrador' : f.numero],
    ['Fecha de expedición', fecha(f.fecha)],
    f.fecha_operacion && f.fecha_operacion !== f.fecha && ['Fecha de la operación', fecha(f.fecha_operacion)],
    !rectificativa && f.fecha_cobro && ['Vencimiento', fecha(f.fecha_cobro)],
    !rectificativa && FORMAS[f.forma_pago] && ['Forma de pago', FORMAS[f.forma_pago]],
    conIban && ['Cuenta (IBAN)', String(f.iban).replace(/\s/g, '').replace(/(.{4})/g, '$1 ').trim()],
  ], [
    cliente.nombre || '—', cliente.nif && `NIF: ${cliente.nif}`, cliente.direccion, localidad(cliente),
    [cliente.telefono, cliente.email].filter(Boolean).join(' · '),
  ]);

  const soloIva = (f.lineas || []).every((l: any) => (l.impuesto || 'IVA') === 'IVA');
  const columnas = COLUMNAS.map(([t, x]): [string, number] => [t === 'IVA' && !soloIva ? 'IMP.' : t, x]);

  const hueco = (alto: number, enTabla = false) => {
    if (y + alto <= LIMITE) return;
    y = nuevaPagina(doc, membrete);
    if (enTabla) y = cabeceraTabla(doc, y, columnas);
  };

  if (rectificativa) {
    partir(doc, `Rectifica la factura ${f.rectifica_numero} de fecha ${fecha(f.rectifica_fecha)}. Motivo: ${f.motivo_rectificacion}`, FIN - M)
      .forEach((t) => { texto(doc, t, M, y); y += 4.5; });
    y += 4;
  }

  // ── Líneas ──
  y = cabeceraTabla(doc, y, columnas);
  for (const l of f.lineas || []) {
    const concepto = partir(doc, l.concepto, 98, 9.5);
    hueco(Math.min(concepto.length, 3) * 4.2, true);
    const unidad = l.unidad && l.unidad !== 'ud' ? ` ${l.unidad}` : '';
    texto(doc, `${numero(l.cantidad)}${unidad}`, COL.uds, y, { al: 'right' });
    texto(doc, importe(l.precio_unitario), COL.precio, y, { al: 'right' });
    texto(doc, `${numero(l.descuento)}%`, COL.dto, y, { al: 'right' });
    texto(doc, f.regimen === 'general' ? `${numero(l.iva)}%` : '—', COL.iva, y, { al: 'right' });
    texto(doc, importe(l.total), FIN, y, { al: 'right' });
    for (const t of concepto) {
      hueco(4, true);
      texto(doc, t, M, y, { tam: 9.5 });
      y += 4.2;
    }
    linea(doc, M, y - 2.2, FIN, y - 2.2);
    y += 2.4;
  }

  // ── Totales ──
  const filasIva = f.regimen === 'general' ? f.desglose_iva || [] : [];
  y += 6;
  hueco(16 + filasIva.length * 5);
  y = totales(doc, y, {
    base: f.subtotal,
    filas: filasIva.map((d: any) => [importe(d.base), `${d.impuesto || 'IVA'} ${importe(d.tipo)}%`, importe(d.cuota)]),
    total: f.total,
  }) + 3;

  // ── Menciones y observaciones ──
  const parrafo = (encabezado: string, cuerpo: string) => {
    if (!cuerpo) return;
    hueco(12);
    texto(doc, encabezado, M, y, { negrita: true, color: NARANJA });
    y += 5;
    for (const t of partir(doc, cuerpo, FIN - M)) { hueco(4); texto(doc, t, M, y); y += 4.2; }
    y += 4;
  };
  if (f.regimen === 'isp') parrafo('IVA', 'Inversión del sujeto pasivo (artículo 84.Uno.2.º f) de la Ley 37/1992, del IVA).');
  if (f.regimen === 'exenta') parrafo('IVA', `Operación exenta de IVA. ${f.mencion_exencion || ''}`);
  parrafo('OBSERVACIONES', f.observaciones || '');

  if (borrador) {
    for (let i = 1; i <= doc.getNumberOfPages(); i++) {
      doc.setPage(i);
      opacidad(doc, 0.12);
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(80);
      doc.setTextColor(0, 0, 0);
      doc.text('BORRADOR', 60, 215, { angle: 45 });
      opacidad(doc, 1);
    }
  }
  pies(doc, { textos: [f.pie, empresa.aviso_legal], referencia: borrador ? 'Borrador' : `${f.numero} (${fecha(f.fecha)})` });

  // jsPDF devuelve "data:application/pdf;...;base64,XXXX"
  return doc.output('datauristring').split('base64,')[1];
}