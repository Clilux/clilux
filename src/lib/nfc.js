/**
 * Utilidades compartidas de lectura/escritura de etiquetas NFC (Web NFC).
 * Web NFC solo está disponible en Chrome para Android; no funciona en iOS,
 * en ordenadores ni dentro de la vista previa embebida del editor.
 */

export const nfcDisponible = () =>
  typeof window !== 'undefined' && 'NDEFReader' in window;

/** ¿La app se está mostrando dentro de un iframe (vista previa del editor)? */
export const enVistaPrevia = () => {
  try {
    return typeof window !== 'undefined' && window.self !== window.top;
  } catch {
    return true;
  }
};

const URL_PUBLICADA = 'https://clilux-maint-app.base44.app';

/**
 * URL que se graba en la etiqueta. Al acercar el móvil, el propio sistema abre
 * la ficha del equipo: funciona en Android y en iPhone, sin depender de Web NFC.
 */
export const urlEquipo = (equipmentId) => {
  const origen = typeof window !== 'undefined' && /^https?:/.test(window.location.origin)
    ? window.location.origin
    : URL_PUBLICADA;
  return `${origen}/EquipmentDetail?id=${encodeURIComponent(equipmentId)}`;
};

/** Traduce el error del navegador a un mensaje claro para el usuario. */
export const mensajeErrorNfc = (err) => {
  const nombre = err?.name || '';
  const msg = err?.message || '';
  if (/editar_equipos|Sin permiso/i.test(msg)) {
    return 'No tienes permiso para modificar equipos. Pídeselo a tu gerente.';
  }
  if (nombre === 'NotAllowedError' || /denied|permission|not allowed/i.test(msg)) {
    return 'El navegador ha bloqueado el acceso al NFC. Abre la app en Chrome para Android (fuera de la vista previa) y acepta el permiso.';
  }
  if (nombre === 'NotSupportedError' || /not supported|disabled|nfc is not/i.test(msg)) {
    return 'El NFC del móvil está desactivado o no está disponible. Actívalo en los ajustes del teléfono; para leer con la app hace falta Chrome en Android.';
  }
  if (nombre === 'NotReadableError') {
    return 'No se pudo leer la etiqueta. Acércala otra vez y no muevas el móvil hasta notar la confirmación.';
  }
  if (nombre === 'NetworkError') {
    return 'El NFC del móvil está desactivado. Actívalo en los ajustes del teléfono.';
  }
  if (nombre === 'AbortError') {
    return 'Lectura cancelada.';
  }
  return msg || 'No se pudo iniciar el lector NFC.';
};

/** Texto legible de un mensaje NDEF (registros de texto o URL). */
export const leerTextoEtiqueta = (message) => {
  for (const record of message?.records || []) {
    if (record.recordType !== 'text' && record.recordType !== 'url') continue;
    let texto = '';
    try {
      texto = record.toText();
    } catch {
      // Algunos navegadores no implementan toText en todos los tipos de registro.
    }
    if (!texto && record.data) {
      try {
        texto = new TextDecoder().decode(record.data);
      } catch {
        texto = '';
      }
    }
    if (texto) return { rawText: texto, tipo: record.recordType };
  }
  return { rawText: '', tipo: null };
};

/**
 * Extrae el ID de equipo del contenido de la etiqueta:
 * "EQUIP:{id}", una URL con ?id= / ?equipment=, o el ID suelto.
 */
export const parseEquipmentId = (rawText) => {
  const texto = (rawText || '').trim();
  if (!texto) return null;

  const etiqueta = texto.match(/EQUIP:\s*([^\s]+)/i);
  if (etiqueta) return etiqueta[1].trim();

  try {
    const url = new URL(texto);
    const id = url.searchParams.get('id') || url.searchParams.get('equipment');
    if (id) return id.trim();
  } catch {
    // No es una URL absoluta; se prueban los demás formatos.
  }

  const query = texto.match(/[?&](?:id|equipment)=([^&\s]+)/i);
  if (query) {
    try {
      return decodeURIComponent(query[1]).trim();
    } catch {
      return query[1].trim();
    }
  }

  // Etiquetas escritas con el ID del equipo directamente.
  if (/^[a-zA-Z0-9_-]{16,40}$/.test(texto)) return texto;

  return null;
};