// Papel con membrete de los documentos comerciales (presupuestos y albaranes).
// Las facturas se generan en el servidor con el mismo diseño: si cambias algo aquí,
// cámbialo también en base44/functions/facturacion/membrete.ts.
export const NARANJA = [233, 137, 72];
export const NEGRO = [20, 20, 20];
export const GRIS = [95, 95, 95];
const LINEA = [195, 200, 204];

export const M = 7;
export const FIN = 203;
export const INICIO = 37; // primera línea útil bajo el membrete
export const LIMITE = 266; // última línea útil antes del pie
export const ALTO_FIRMA = 36; // hueco que necesita la firma, con su separación
export const Y_FIRMA = LIMITE - 28; // la firma va siempre al pie de la última página

export const importe = (n) => {
  const [e, d] = Math.abs(Number(n) || 0).toFixed(2).split('.');
  return `${Number(n) < 0 ? '-' : ''}${e.replace(/\B(?=(\d{3})+(?!\d))/g, '.')},${d}`;
};
export const euros = (n) => `${importe(n)} €`;

export function texto(doc, t, x, y, o = {}) {
  doc.setFont('helvetica', o.negrita ? 'bold' : 'normal');
  doc.setFontSize(o.tam || 9);
  doc.setTextColor(...(o.color || NEGRO));
  doc.text(t, x, y, { align: o.al || 'left' });
}

/** Parte un texto en líneas con la misma letra con la que se va a escribir. */
export function partir(doc, t, ancho, tam = 9, negrita = false) {
  doc.setFont('helvetica', negrita ? 'bold' : 'normal');
  doc.setFontSize(tam);
  return doc.splitTextToSize(String(t || ''), ancho);
}

export function linea(doc, x1, y1, x2, y2, color = LINEA, grosor = 0.3) {
  doc.setDrawColor(...color);
  doc.setLineWidth(grosor);
  doc.line(x1, y1, x2, y2);
}

const opacidad = (doc, valor) => doc.setGState(new doc.GState({ opacity: valor }));

/** Fondo, logo y datos de la empresa. Se dibuja antes que el contenido de la página. */
export function dibujarPagina(doc, { empresa: e, logo, fondo }) {
  if (fondo) {
    doc.addImage(fondo.data, fondo.formato, 0, 0, 210, 297, 'fondo', 'FAST');
    // Velo blanco: el texto se lee bien aunque pase por encima del dibujo.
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
  const columna = (x, filas) => {
    linea(doc, x, 8, x, 24, NARANJA, 0.5);
    filas.filter(Boolean).flatMap((t) => partir(doc, t, 54, 7)).slice(0, 5)
      .forEach((t, i) => texto(doc, t, x + 4, 10.5 + i * 3.3, { tam: 7 }));
  };
  columna(88.5, [e.nombre, e.direccion, e.localidad, e.cif]);
  columna(152.5, [e.acreditacion, e.email, e.web, e.telefono && `Teléfono: ${e.telefono}`]);
}

export function nuevaPagina(doc, membrete) {
  doc.addPage();
  dibujarPagina(doc, membrete);
  return INICIO;
}

/** Título centrado y, debajo, el asunto del documento. Devuelve la siguiente altura libre. */
export function titulo(doc, principal, asunto) {
  texto(doc, principal, 105, 37, { tam: 19, negrita: true, al: 'center' });
  const lineas = asunto ? partir(doc, asunto, 170, 12) : [];
  lineas.forEach((t, i) => texto(doc, t, 105, 43 + i * 5, { tam: 12, al: 'center' }));
  return 43 + Math.max(lineas.length, 1) * 5 + 3;
}

/** Bloque con encabezado naranja. Cada fila es un texto o [etiqueta, valor]. */
function bloque(doc, x, y, ancho, encabezado, filas) {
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

/** Datos del documento a la izquierda y del cliente a la derecha. */
export function datos(doc, y, encabezado, filasDocumento, filasCliente) {
  const fin = Math.max(
    bloque(doc, M, y, 92, encabezado, filasDocumento),
    bloque(doc, 111, y, 90, 'DATOS DEL CLIENTE', filasCliente),
  );
  linea(doc, 104, y - 2.5, 104, fin - 2, NARANJA, 0.4);
  return fin + 6;
}

/** Encabezado de la tabla. `columnas`: [texto, x] alineadas a la derecha. */
export function cabeceraTabla(doc, y, columnas) {
  const estilo = { tam: 9, negrita: true, color: NARANJA };
  texto(doc, 'NOMBRE', M, y, estilo);
  columnas.forEach(([t, x]) => texto(doc, t, x, y, { ...estilo, al: 'right' }));
  linea(doc, M, y + 1.8, FIN, y + 1.8, LINEA, 0.5);
  return y + 6.5;
}

/** Totales, a la derecha. Devuelve la siguiente altura libre. */
export function totales(doc, y, { base, filas = [], total }) {
  const x = 134;
  texto(doc, 'BASE', x, y, { tam: 10, negrita: true, color: NARANJA });
  texto(doc, euros(base), FIN, y, { tam: 10, color: NARANJA, al: 'right' });
  linea(doc, x, y + 2, FIN, y + 2);
  let yy = y + 6;
  filas.forEach(([izquierda, centro, derecha]) => {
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

/** Recuadro para la firma del cliente (con la firma dentro, si ya la hay). */
export function recuadroFirma(doc, y, pie, firma) {
  doc.setDrawColor(...LINEA);
  doc.setLineWidth(0.3);
  doc.setFillColor(255, 255, 255);
  doc.rect(M, y - 4, 58, 32, 'FD');
  if (firma) doc.addImage(firma, 'PNG', M + 3, y - 3, 52, 26, undefined, 'FAST');
  texto(doc, partir(doc, pie, 54, 7)[0] || '', M + 2, y + 26, { tam: 7, color: GRIS });
  return y + 34;
}

/** Texto legal, referencia y numeración en todas las páginas. */
export function pies(doc, { textos = [], referencia }) {
  const total = doc.getNumberOfPages();
  const lineas = textos.filter(Boolean).flatMap((t) => partir(doc, t, FIN - M - 2, 6.3)).slice(0, 6);
  for (let i = 1; i <= total; i += 1) {
    doc.setPage(i);
    lineas.forEach((t, k) => texto(doc, t, M + 1, 286 - (lineas.length - 1 - k) * 2.7, { tam: 6.3 }));
    linea(doc, M, 287.6, FIN, 287.6, NARANJA, 0.5);
    texto(doc, referencia, M, 291.5, { tam: 7.5, color: GRIS });
    texto(doc, `${i} / ${total}`, FIN, 291.5, { tam: 8, color: GRIS, al: 'right' });
  }
}