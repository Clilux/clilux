// Datos e imágenes de la empresa y del cliente para los documentos PDF.
// El diseño de la página está en pdf-membrete.js.
import { format } from 'date-fns';

export const fdate = (f) => {
  if (!f) return '—';
  try { return format(new Date(f), 'dd/MM/yyyy'); } catch { return f; }
};

const formatoImagen = (dataUrl = '') =>
  /^data:image\/jpe?g/i.test(dataUrl) ? 'JPEG' : /^data:image\/webp/i.test(dataUrl) ? 'WEBP' : 'PNG';

/**
 * jsPDF no admite URLs remotas: la imagen se carga como data URL junto a sus
 * medidas para poder escalarla sin deformarla. Devuelve null si no se puede leer.
 */
export async function cargarImagen(url) {
  if (!url) return null;
  try {
    const res = await fetch(url);
    if (!res.ok) return null;
    const blob = await res.blob();
    const data = await new Promise((resolve, reject) => {
      const lector = new FileReader();
      lector.onload = () => resolve(lector.result);
      lector.onerror = reject;
      lector.readAsDataURL(blob);
    });
    const medidas = await new Promise((resolve, reject) => {
      const img = new Image();
      img.onload = () => resolve({ w: img.naturalWidth || 1, h: img.naturalHeight || 1 });
      img.onerror = reject;
      img.src = data;
    });
    return { data, formato: formatoImagen(data), ...medidas };
  } catch {
    return null;
  }
}

/** Devuelve únicamente el data URL de la imagen (o null). */
export async function imagenADataURL(url) {
  return (await cargarImagen(url))?.data || null;
}

const localidad = (e) => [e.postal_code, e.city, e.province !== e.city && e.province].filter(Boolean).join(', ');

/** Todo lo que necesita el membrete: datos de la empresa, logo y fondo de página. */
export async function cargarMembrete(empresa) {
  const e = empresa || {};
  const [logo, fondo] = await Promise.all([cargarImagen(e.logo_url), cargarImagen(e.fondo_documentos_url)]);
  return {
    logo,
    fondo,
    empresa: {
      nombre: e.name || '', cif: e.cif || '', direccion: e.address || '', localidad: localidad(e),
      acreditacion: e.acreditacion || '', email: e.email || '', web: e.web || '', telefono: e.phone || '',
    },
  };
}

/** Líneas con los datos fiscales de un cliente. */
export function datosCliente(client, nombre = '') {
  const c = client || {};
  return [c.name || nombre || '—', c.cif, c.address, localidad(c)].filter(Boolean);
}