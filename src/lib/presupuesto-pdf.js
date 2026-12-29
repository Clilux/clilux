// Documento PDF de un presupuesto (A4) con el membrete de la empresa y la
// jerarquía de capítulos y partidas.
import { jsPDF } from 'jspdf';
import { arbolDe, cantidadPartida, esCapitulo, importeNodo, medicionTotal } from '@/lib/presto-arbol';
import { numeroArchivo } from '@/lib/numeracion';
import { cargarMembrete, datosCliente, fdate } from '@/lib/pdf-marca';
import {
  ALTO_FIRMA, FIN, GRIS, LIMITE, M, NARANJA, Y_FIRMA, cabeceraTabla, datos, dibujarPagina, importe, linea,
  nuevaPagina, partir, pies, recuadroFirma, texto, titulo, totales,
} from '@/lib/pdf-membrete';

const COL = { uds: 139, precio: 160, dto: 177 };
const COLUMNAS = [['UDS.', COL.uds], ['PRECIO', COL.precio], ['DTO.', COL.dto], ['SUBTOTAL', FIN]];
const ANCHO_NOMBRE = 108;

const medidas = (m) => [m.unidades, m.longitud, m.ancho, m.alto].map(v => (v === '' || v === undefined ? 1 : v));

// Una única medición sin etiqueta ni dimensiones ya se ve en la columna de unidades.
const conDetalle = (meds) =>
  meds.length > 1 || meds.some(m => m.etiqueta || medidas(m).slice(1).some(v => Number(v) !== 1));

export async function buildPresupuestoPDF({ presupuesto, client, empresa }) {
  const p = presupuesto || {};
  const membrete = await cargarMembrete(empresa);
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  dibujarPagina(doc, membrete);

  let y = titulo(doc, 'PRESUPUESTO DE TRABAJO', p.titulo);
  y = datos(doc, y, 'DATOS DE PRESUPUESTO DE TRABAJO', [
    ['Número', p.numero || '—'],
    ['Fecha', fdate(p.fecha)],
    p.fecha_validez && ['Válido hasta', fdate(p.fecha_validez)],
    p.created_by_name && ['Creado por', p.created_by_name],
  ], datosCliente(client, p.cliente_nombre));

  const hueco = (alto, enTabla = true) => {
    if (y + alto <= LIMITE) return;
    y = nuevaPagina(doc, membrete);
    if (enTabla) y = cabeceraTabla(doc, y, COLUMNAS);
  };

  // ── Capítulos y partidas ────────────────────────────────────────
  const capitulo = (n, x) => {
    const nombre = partir(doc, (n.resumen || n.codigo || '').toUpperCase(), 180 - x, 10, true);
    hueco(nombre.length * 4.5 + 16);
    nombre.forEach((t) => { texto(doc, t, x, y, { tam: 10, negrita: true, color: NARANJA }); y += 4.5; });
    texto(doc, `Subtotal: ${importe(importeNodo(n))}`, x, y, { tam: 9, negrita: true });
    linea(doc, M, y + 2, FIN, y + 2);
    y += 6.5;
  };

  const partida = (n, x) => {
    const ancho = ANCHO_NOMBRE - (x - M);
    const nombre = partir(doc, n.resumen || n.codigo || '', ancho, 9.5);
    const detalle = n.texto ? partir(doc, n.texto, ancho, 9) : [];
    const meds = n.mediciones || [];
    hueco(nombre.length * 4.2 + Math.min(detalle.length, 2) * 4);

    const unidad = n.unidad && n.unidad !== 'ud' ? ` ${n.unidad}` : '';
    texto(doc, `${importe(cantidadPartida(n))}${unidad}`, COL.uds, y, { al: 'right' });
    texto(doc, importe(n.precio), COL.precio, y, { al: 'right' });
    texto(doc, `${importe(n.descuento)}%`, COL.dto, y, { al: 'right' });
    texto(doc, importe(importeNodo(n)), FIN, y, { al: 'right' });
    nombre.forEach((t) => { texto(doc, t, x, y, { tam: 9.5 }); y += 4.2; });
    detalle.forEach((t) => { hueco(4); texto(doc, t, x, y, { color: GRIS }); y += 4; });

    if (conDetalle(meds)) {
      meds.forEach((m) => {
        hueco(3.6);
        texto(doc, `${m.etiqueta ? `${m.etiqueta}: ` : ''}${medidas(m).join(' × ')}`, x + 3, y, { tam: 7.5, color: GRIS });
        texto(doc, importe(medicionTotal(m)), COL.uds, y, { tam: 7.5, color: GRIS, al: 'right' });
        y += 3.6;
      });
    }
    linea(doc, M, y - 2.2, FIN, y - 2.2);
    y += 2.4;
  };

  const emitir = (nodos, x) => nodos.forEach((n) => {
    if (esCapitulo(n)) {
      capitulo(n, x);
      emitir(n.hijos || [], x + (n.hijos || []).some(esCapitulo) * 3);
    } else {
      partida(n, x);
    }
  });

  y = cabeceraTabla(doc, y, COLUMNAS);
  emitir(arbolDe(p), M);

  // ── Totales ─────────────────────────────────────────────────────
  y += 6;
  hueco(24, false);
  const base = Number(p.subtotal) || 0;
  const iva = Number(p.iva) || 0;
  const total = Number(p.total) || base * (1 + iva / 100);
  const cuota = total - base; // así base + IVA cuadra siempre al céntimo con el total
  y = totales(doc, y, {
    base,
    filas: [[importe(base), `${p.impuesto || 'IVA'} ${importe(iva)}%`, importe(cuota)]],
    total,
  }) + 3;

  // ── Observaciones y condiciones ─────────────────────────────────
  const apartado = (encabezado, cuerpo, vinetas) => {
    const parrafos = String(cuerpo || '').split('\n').map(t => t.trim()).filter(Boolean);
    if (!parrafos.length) return;
    const lineas = parrafos.flatMap((t) =>
      partir(doc, t.replace(/^[•\-–]\s*/, vinetas ? '' : '$&'), 190).map((l, i) => ({ l, vineta: vinetas && i === 0 })));
    // El apartado pasa entero a la página siguiente cuando no cabe en esta.
    hueco(Math.min(lineas.length * 4.2 + 8, LIMITE - 40), false);
    texto(doc, encabezado, M, y, { tam: 9.5, negrita: true });
    linea(doc, M, y + 2, FIN, y + 2);
    y += 7;
    lineas.forEach(({ l, vineta }) => {
      hueco(4, false);
      if (vineta) texto(doc, '•', M + 1, y);
      texto(doc, l, M + (vinetas ? 4 : 0), y);
      y += 4.2;
    });
    y += 5;
  };
  apartado('Observaciones', p.observaciones, false);
  apartado('Información del presupuesto', empresa?.condiciones_presupuesto, true);

  // La firma cierra el documento, al pie de la última página.
  hueco(ALTO_FIRMA, false);
  recuadroFirma(doc, Y_FIRMA, 'Conforme del cliente (firma y fecha)');

  pies(doc, { textos: [empresa?.aviso_legal], referencia: `${p.numero || 'Borrador'} (${fdate(p.fecha)})` });
  return doc;
}

export async function descargarPresupuestoPDF(args) {
  const doc = await buildPresupuestoPDF(args);
  doc.save(`Presupuesto_${numeroArchivo(args?.presupuesto?.numero)}.pdf`);
}