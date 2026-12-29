// Documento PDF de un albarán de trabajo (A4) con el membrete de la empresa.
import { jsPDF } from 'jspdf';
import { cargarMembrete, fdate, imagenADataURL } from '@/lib/pdf-marca';
import {
  ALTO_FIRMA, FIN, LIMITE, M, Y_FIRMA, cabeceraTabla, datos, dibujarPagina, importe, linea,
  nuevaPagina, partir, pies, recuadroFirma, texto, titulo, totales,
} from '@/lib/pdf-membrete';

const COL = { uds: 139, precio: 160, dto: 177 };

/** `hideRates`: sin precios ni totales, para quien no tiene permiso para verlos. */
export async function buildAlbaranPDF({ albaran = {}, lineas = [], hideRates = false, empresa }) {
  const [membrete, firma] = await Promise.all([cargarMembrete(empresa), imagenADataURL(albaran.firma_url)]);
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const columnas = hideRates
    ? [['UDS.', FIN]]
    : [['UDS.', COL.uds], ['PRECIO', COL.precio], ['DTO.', COL.dto], ['SUBTOTAL', FIN]];
  dibujarPagina(doc, membrete);

  let y = titulo(doc, 'ALBARÁN DE TRABAJO', albaran.titulo);
  y = datos(doc, y, 'DATOS DEL ALBARÁN', [
    ['Número', albaran.numero || '—'],
    ['Fecha', fdate(albaran.fecha)],
    albaran.tecnico_nombre && ['Técnico', albaran.tecnico_nombre],
    albaran.obra_nombre && ['Obra', albaran.obra_nombre],
    albaran.capitulo && ['Capítulo', albaran.capitulo],
  ], [albaran.client_name || '—', albaran.client_email]);

  const hueco = (alto, enTabla = true) => {
    if (y + alto <= LIMITE) return;
    y = nuevaPagina(doc, membrete);
    if (enTabla) y = cabeceraTabla(doc, y, columnas);
  };

  y = cabeceraTabla(doc, y, columnas);
  lineas.forEach((l) => {
    const concepto = partir(doc, l.descripcion || l.concepto || '', hideRates ? 160 : 108, 9.5);
    hueco(Math.min(concepto.length, 3) * 4.2);
    const unidad = l.unidad && l.unidad !== 'ud' ? ` ${l.unidad}` : '';
    texto(doc, `${importe(l.cantidad)}${unidad}`, hideRates ? FIN : COL.uds, y, { al: 'right' });
    if (!hideRates) {
      texto(doc, importe(l.precio_unitario), COL.precio, y, { al: 'right' });
      texto(doc, `${importe(l.descuento)}%`, COL.dto, y, { al: 'right' });
      texto(doc, importe(l.subtotal), FIN, y, { al: 'right' });
    }
    concepto.forEach((t) => { hueco(4); texto(doc, t, M, y, { tam: 9.5 }); y += 4.2; });
    linea(doc, M, y - 2.2, FIN, y - 2.2);
    y += 2.4;
  });

  y += 6;
  hueco(24, false);
  if (!hideRates) {
    const base = lineas.reduce((s, l) => s + (Number(l.cantidad) || 0) * (Number(l.precio_unitario) || 0), 0);
    const total = lineas.reduce((s, l) => s + (Number(l.subtotal) || 0), 0);
    const descuento = base - total;
    y = totales(doc, y, { base, filas: descuento > 0.004 ? [['Descuento', '', `-${importe(descuento)}`]] : [], total });
  }
  // La firma cierra el documento, al pie de la última página.
  hueco(ALTO_FIRMA, false);
  recuadroFirma(doc, Y_FIRMA, firma ? `Firmado por: ${albaran.firmante_nombre || albaran.client_name || '—'}` : 'Firma del cliente', firma);

  pies(doc, { textos: [empresa?.aviso_legal], referencia: `${albaran.numero || 'Borrador'} (${fdate(albaran.fecha)})` });
  return doc;
}