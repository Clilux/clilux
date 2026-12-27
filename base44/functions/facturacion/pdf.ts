import { jsPDF } from 'npm:jspdf@4.0.0';

const AZUL: [number, number, number] = [30, 64, 175];
const GRIS: [number, number, number] = [100, 116, 139];
const TEXTO: [number, number, number] = [30, 41, 59];
const W = 210;
const M = 16;
const FIN = W - M;

const importe = (n: any) => {
  const [e, d] = Math.abs(Number(n) || 0).toFixed(2).split('.');
  return `${Number(n) < 0 ? '-' : ''}${e.replace(/\B(?=(\d{3})+(?!\d))/g, '.')},${d}`;
};
const euros = (n: any) => `${importe(n)} €`;
const numero = (n: any) => String(Number(n) || 0).replace('.', ',');
const fecha = (f: any) => (f ? String(f).slice(0, 10).split('-').reverse().join('/') : '');

const FORMAS: Record<string, string> = {
  contado: 'Contado', transferencia: 'Transferencia bancaria', tarjeta: 'Tarjeta', domiciliado: 'Domiciliación bancaria',
  confirming: 'Confirming', pagare: 'Pagaré', financiado: 'Financiado',
};

async function cargarLogo(url: string) {
  if (!url) return null;
  try {
    const res = await fetch(url, { signal: AbortSignal.timeout(8000) });
    const tipo = res.headers.get('content-type') || '';
    if (!res.ok || !/png|jpe?g/.test(tipo)) return null;
    return { bytes: new Uint8Array(await res.arrayBuffer()), formato: tipo.includes('png') ? 'PNG' : 'JPEG' };
  } catch {
    return null; // sin logo la factura sigue siendo válida
  }
}

/** Factura en PDF (A4). Los borradores salen marcados y sin número. */
export async function facturaPDF(f: any, emisor: any, cliente: any, logoUrl: string) {
  const doc = new jsPDF({ unit: 'mm', format: 'a4' });
  const borrador = f.status === 'borrador';
  const rectificativa = f.tipo === 'rectificativa';
  const texto = (t: string, x: number, y: number, o: any = {}) => {
    doc.setFont('helvetica', o.negrita ? 'bold' : 'normal');
    doc.setFontSize(o.tam || 9);
    doc.setTextColor(...((o.color || TEXTO) as [number, number, number]));
    doc.text(t, x, y, { align: o.al || 'left' });
  };

  // ── Cabecera ──
  const logo = await cargarLogo(logoUrl);
  if (logo) {
    try {
      const p = doc.getImageProperties(logo.bytes);
      const escala = Math.min(45 / p.width, 22 / p.height);
      doc.addImage(logo.bytes, logo.formato, M, 14, p.width * escala, p.height * escala, undefined, 'FAST');
    } catch { /* imagen no compatible */ }
  }
  texto(rectificativa ? 'FACTURA RECTIFICATIVA' : 'FACTURA', FIN, 20, { al: 'right', tam: 17, negrita: true, color: AZUL });
  texto(borrador ? 'BORRADOR' : f.numero, FIN, 27, { al: 'right', tam: 12, negrita: true });
  const meta = [
    `Fecha de expedición: ${fecha(f.fecha)}`,
    f.fecha_operacion && f.fecha_operacion !== f.fecha && `Fecha de la operación: ${fecha(f.fecha_operacion)}`,
    !rectificativa && f.fecha_cobro && `Vencimiento: ${fecha(f.fecha_cobro)}`,
  ].filter(Boolean) as string[];
  meta.forEach((t, i) => texto(t, FIN, 33 + i * 4.6, { al: 'right', color: GRIS }));

  // ── Emisor y cliente ──
  const bloque = (titulo: string, d: any, x: number, y: number) => {
    texto(titulo, x, y, { tam: 7.5, negrita: true, color: AZUL });
    const filas = [
      d.nif && `NIF: ${d.nif}`,
      d.direccion,
      [d.codigo_postal, d.ciudad, d.provincia && d.provincia !== d.ciudad ? `(${d.provincia})` : ''].filter(Boolean).join(' '),
      [d.telefono, d.email].filter(Boolean).join(' · '),
    ].filter(Boolean).flatMap((t) => { doc.setFontSize(9); return doc.splitTextToSize(String(t), 82); });
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(10.5);
    const nombre = doc.splitTextToSize(d.nombre || '—', 80);
    nombre.forEach((t: string, i: number) => texto(t, x, y + 6 + i * 4.8, { tam: 10.5, negrita: true }));
    const y0 = y + 6 + nombre.length * 4.8;
    filas.forEach((t: string, i: number) => texto(t, x, y0 + i * 4.5, { color: GRIS }));
    return y0 + filas.length * 4.5;
  };
  let y = Math.max(bloque('EMISOR', emisor, M, 52), bloque('CLIENTE', cliente, 112, 52)) + 5;

  if (rectificativa) {
    const aviso = doc.splitTextToSize(
      `Rectifica la factura ${f.rectifica_numero} de fecha ${fecha(f.rectifica_fecha)}. Motivo: ${f.motivo_rectificacion}`, W - M * 2 - 8);
    doc.setFillColor(239, 246, 255);
    doc.rect(M, y, W - M * 2, aviso.length * 4.5 + 5, 'F');
    aviso.forEach((t: string, i: number) => texto(t, M + 4, y + 5.5 + i * 4.5));
    y += aviso.length * 4.5 + 10;
  }

  // ── Líneas ──
  const COL = { cant: 118, precio: 141, dto: 154, iva: 167 };
  const cabecera = () => {
    doc.setFillColor(...AZUL);
    doc.rect(M, y, W - M * 2, 8, 'F');
    const c = { tam: 8, negrita: true, color: [255, 255, 255], al: 'right' };
    texto('CONCEPTO', M + 3, y + 5.3, { ...c, al: 'left' });
    texto('CANT.', COL.cant, y + 5.3, c);
    texto('PRECIO', COL.precio, y + 5.3, c);
    texto('DTO.', COL.dto, y + 5.3, c);
    texto('IVA', COL.iva, y + 5.3, c);
    texto('IMPORTE', FIN - 3, y + 5.3, c);
    y += 13;
  };
  const hueco = (alto: number, conCabecera = false) => {
    if (y + alto <= 272) return;
    doc.addPage();
    y = 20;
    if (conCabecera) cabecera();
  };
  cabecera();
  for (const l of f.lineas || []) {
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9);
    const concepto: string[] = doc.splitTextToSize(l.concepto, 80);
    concepto.forEach((t, i) => {
      hueco(6, true);
      texto(t, M + 3, y);
      if (i === 0) {
        texto(`${numero(l.cantidad)} ${l.unidad || ''}`.trim(), COL.cant, y, { al: 'right' });
        texto(importe(l.precio_unitario), COL.precio, y, { al: 'right' });
        texto(l.descuento ? `${numero(l.descuento)}%` : '', COL.dto, y, { al: 'right' });
        texto(f.regimen === 'general' ? `${numero(l.iva)}%` : '—', COL.iva, y, { al: 'right' });
        texto(euros(l.total), FIN - 3, y, { al: 'right' });
      }
      y += 4.4;
    });
    doc.setDrawColor(226, 232, 240);
    doc.line(M, y - 1.2, FIN, y - 1.2);
    y += 3.6;
  }

  // ── Totales ──
  const filasIva = f.regimen === 'general' ? f.desglose_iva || [] : [];
  hueco(18 + filasIva.length * 11);
  y += 3;
  const fila = (etiqueta: string, valor: any) => {
    texto(etiqueta, 125, y, { color: GRIS });
    texto(euros(valor), FIN - 3, y, { al: 'right' });
    y += 5.5;
  };
  for (const d of filasIva) {
    fila(`Base imponible ${numero(d.tipo)}%`, d.base);
    fila(`IVA ${numero(d.tipo)}%`, d.cuota);
  }
  if (!filasIva.length) fila('Base imponible', f.subtotal);
  doc.setFillColor(...AZUL);
  doc.rect(122, y - 2, FIN - 122, 10, 'F');
  texto('TOTAL', 125, y + 4.6, { negrita: true, tam: 11, color: [255, 255, 255] });
  texto(euros(f.total), FIN - 3, y + 4.6, { negrita: true, tam: 12, color: [255, 255, 255], al: 'right' });
  y += 17;

  // ── Menciones, pago y observaciones ──
  const parrafo = (titulo: string, cuerpo: string) => {
    if (!cuerpo) return;
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9);
    const lineas: string[] = doc.splitTextToSize(cuerpo, W - M * 2);
    hueco(12);
    texto(titulo, M, y, { tam: 7.5, negrita: true, color: AZUL });
    y += 5;
    for (const t of lineas) { hueco(5); texto(t, M, y); y += 4.5; }
    y += 3.5;
  };
  if (f.regimen === 'isp') parrafo('IVA', 'Inversión del sujeto pasivo (artículo 84.Uno.2.º f) de la Ley 37/1992, del IVA).');
  if (f.regimen === 'exenta') parrafo('IVA', `Operación exenta de IVA. ${f.mencion_exencion || ''}`);
  if (!rectificativa) {
    parrafo('FORMA DE PAGO', [
      FORMAS[f.forma_pago] || '',
      f.forma_pago === 'transferencia' && f.iban ? `IBAN: ${String(f.iban).replace(/\s/g, '').replace(/(.{4})/g, '$1 ').trim()}` : '',
    ].filter(Boolean).join('  ·  '));
  }
  parrafo('OBSERVACIONES', f.observaciones || '');

  // ── Pie de todas las páginas ──
  const paginas = doc.getNumberOfPages();
  for (let i = 1; i <= paginas; i++) {
    doc.setPage(i);
    if (borrador) {
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(60);
      doc.setTextColor(226, 232, 240);
      doc.text('BORRADOR', W / 2, 190, { align: 'center', angle: 35 });
    }
    doc.setFontSize(7.5);
    const pie: string[] = doc.splitTextToSize(f.pie || '', W - M * 2 - 25).slice(0, 2);
    pie.forEach((t, k) => texto(t, M, 284 + k * 3.6, { tam: 7.5, color: GRIS }));
    texto(`${borrador ? 'Borrador' : f.numero} · ${i}/${paginas}`, FIN, 284, { tam: 7.5, color: GRIS, al: 'right' });
  }

  // jsPDF devuelve "data:application/pdf;...;base64,XXXX"
  return doc.output('datauristring').split('base64,')[1];
}