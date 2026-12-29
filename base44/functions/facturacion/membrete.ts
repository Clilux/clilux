// Papel con membrete de las facturas. Mismo diseño que src/lib/pdf-membrete.js
// (presupuestos y albaranes, que se generan en el navegador): cambia los dos a la vez.
type Color = [number, number, number];
export const NARANJA: Color = [233, 137, 72];
export const NEGRO: Color = [20, 20, 20];
export const GRIS: Color = [95, 95, 95];
const LINEA: Color = [195, 200, 204];

export const M = 7;
export const FIN = 203;
export const INICIO = 37;
export const LIMITE = 266;

export const importe = (n: any) => {
  const [e, d] = Math.abs(Number(n) || 0).toFixed(2).split('.');
  return `${Number(n) < 0 ? '-' : ''}${e.replace(/\B(?=(\d{3})+(?!\d))/g, '.')},${d}`;
};
export const euros = (n: any) => `${importe(n)} €`;

export function texto(doc: any, t: string, x: number, y: number, o: any = {}) {
  doc.setFont('helvetica', o.negrita ? 'bold' : 'normal');
  doc.setFontSize(o.tam || 9);
  doc.setTextColor(...(o.color || NEGRO));
  doc.text(t, x, y, { align: o.al || 'left' });
}

export function partir(doc: any, t: any, ancho: number, tam = 9, negrita = false): string[] {
  doc.setFont('helvetica', negrita ? 'bold' : 'normal');
  doc.setFontSize(tam);
  return doc.splitTextToSize(String(t || ''), ancho);
}

export function linea(doc: any, x1: number, y1: number, x2: number, y2: number, color: Color = LINEA, grosor = 0.3) {
  doc.setDrawColor(...color);
  doc.setLineWidth(grosor);
  doc.line(x1, y1, x2, y2);
}

export const opacidad = (doc: any, valor: number) => doc.setGState(new doc.GState({ opacity: valor }));

/** Carga el logo o el fondo. Sin imagen, la factura sigue siendo válida. */
export async function cargarImagen(doc: any, url: string) {
  if (!url) return null;
  try {
    const res = await fetch(url, { signal: AbortSignal.timeout(8000) });
    if (!res.ok) return null;
    const data = new Uint8Array(await res.arrayBuffer());
    const formato = data[0] === 0x89 ? 'PNG' : data[0] === 0xff ? 'JPEG' : '';
    if (!formato) return null;
    const p = doc.getImageProperties(data);
    return { data, formato, w: p.width, h: p.height };
  } catch {
    return null;
  }
}

export function dibujarPagina(doc: any, { empresa: e, logo, fondo }: any) {
  if (fondo) {
    doc.addImage(fondo.data, fondo.formato, 0, 0, 210, 297, 'fondo', 'FAST');
    opacidad(doc, 0.6);
    doc.setFillColor(255, 255, 255);
    doc.roundedRect(4, 30, 202, 260, 2, 2, 'F');
    opacidad(doc, 1);
  }
  if (logo) {
    const escala = Math.min(56 / logo.w, 22 / logo.h);
    doc.addImage(logo.data, logo.formato, 11, 5, logo.w * escala, logo.h * escala, 'logo', 'FAST');
  } else {
    partir(doc, e.nombre, 72, 14, true).slice(0, 2).forEach((t, i) => texto(doc, t, 11, 14 + i * 6, { tam: 14, negrita: true }));
  }
  const columna = (x: number, filas: any[]) => {
    linea(doc, x, 8, x, 24, NARANJA, 0.5);
    filas.filter(Boolean).flatMap((t) => partir(doc, t, 54, 7)).slice(0, 5)
      .forEach((t, i) => texto(doc, t, x + 4, 10.5 + i * 3.3, { tam: 7 }));
  };
  columna(88.5, [e.nombre, e.direccion, e.localidad, e.cif]);
  columna(152.5, [e.acreditacion, e.email, e.web, e.telefono && `Teléfono: ${e.telefono}`]);
}

export function nuevaPagina(doc: any, membrete: any) {
  doc.addPage();
  dibujarPagina(doc, membrete);
  return INICIO;
}

export function titulo(doc: any, principal: string, asunto: string) {
  texto(doc, principal, 105, 37, { tam: 19, negrita: true, al: 'center' });
  const lineas = asunto ? partir(doc, asunto, 170, 12) : [];
  lineas.forEach((t, i) => texto(doc, t, 105, 43 + i * 5, { tam: 12, al: 'center' }));
  return 43 + Math.max(lineas.length, 1) * 5 + 3;
}

function bloque(doc: any, x: number, y: number, ancho: number, encabezado: string, filas: any[]) {
  texto(doc, encabezado, x, y, { tam: 9, negrita: true, color: NARANJA });
  linea(doc, x, y + 1.6, x + ancho - 14, y + 1.6);
  let yy = y + 6;
  filas.filter(Boolean).forEach((f, i) => {
    const [etiqueta, valor] = Array.isArray(f) ? [`${f[0]}: `, f[1]] : ['', f];
    const negrita = !!etiqueta || i === 0;
    texto(doc, etiqueta, x, yy);
    const sangria = etiqueta ? doc.getTextWidth(etiqueta) : 0;
    partir(doc, valor, ancho - sangria, 9, negrita).forEach((t) => {
      texto(doc, t, x + sangria, yy, { negrita });
      yy += 4;
    });
  });
  return yy;
}

export function datos(doc: any, y: number, encabezado: string, filasDocumento: any[], filasCliente: any[]) {
  const fin = Math.max(
    bloque(doc, M, y, 92, encabezado, filasDocumento),
    bloque(doc, 111, y, 90, 'DATOS DEL CLIENTE', filasCliente),
  );
  linea(doc, 104, y - 2.5, 104, fin - 2, NARANJA, 0.4);
  return fin + 6;
}

export function cabeceraTabla(doc: any, y: number, columnas: [string, number][]) {
  const estilo = { tam: 9, negrita: true, color: NARANJA };
  texto(doc, 'NOMBRE', M, y, estilo);
  columnas.forEach(([t, x]) => texto(doc, t, x, y, { ...estilo, al: 'right' }));
  linea(doc, M, y + 1.8, FIN, y + 1.8, LINEA, 0.5);
  return y + 6.5;
}

export function totales(doc: any, y: number, { base, filas = [], total }: any) {
  const x = 134;
  texto(doc, 'BASE', x, y, { tam: 10, negrita: true, color: NARANJA });
  texto(doc, euros(base), FIN, y, { tam: 10, color: NARANJA, al: 'right' });
  linea(doc, x, y + 2, FIN, y + 2);
  let yy = y + 6;
  filas.forEach(([izquierda, centro, derecha]: string[]) => {
    texto(doc, izquierda, x, yy, { tam: 8.5 });
    texto(doc, centro, 173, yy, { tam: 8.5, al: 'right' });
    texto(doc, derecha, FIN, yy, { tam: 8.5, al: 'right' });
    yy += 5;
  });
  if (filas.length) linea(doc, x, yy - 3, FIN, yy - 3);
  texto(doc, 'TOTAL', x, yy + 2, { tam: 12, negrita: true, color: NARANJA });
  texto(doc, euros(total), FIN, yy + 2, { tam: 13, negrita: true, al: 'right' });
  return yy + 8;
}

export function pies(doc: any, { textos = [], referencia }: any) {
  const total = doc.getNumberOfPages();
  const lineas = textos.filter(Boolean).flatMap((t: string) => partir(doc, t, FIN - M - 2, 6.3)).slice(0, 6);
  for (let i = 1; i <= total; i += 1) {
    doc.setPage(i);
    lineas.forEach((t: string, k: number) => texto(doc, t, M + 1, 286 - (lineas.length - 1 - k) * 2.7, { tam: 6.3 }));
    linea(doc, M, 287.6, FIN, 287.6, NARANJA, 0.5);
    texto(doc, referencia, M, 291.5, { tam: 7.5, color: GRIS });
    texto(doc, `${i} / ${total}`, FIN, 291.5, { tam: 8, color: GRIS, al: 'right' });
  }
}