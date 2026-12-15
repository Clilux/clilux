import React, { useRef, useState } from 'react';
import { base44 } from '@/api/base44Client';
import { Loader2, Package } from 'lucide-react';
import { toast } from 'sonner';

/**
 * Miniatura del artículo con carga directa: al pulsarla se elige una imagen,
 * se sube y se guarda en la ficha del artículo al momento.
 */
export default function FotoArticulo({ articulo, onCambio }) {
  const inputRef = useRef(null);
  const [subiendo, setSubiendo] = useState(false);

  const elegir = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setSubiendo(true);
    try {
      const res = await base44.integrations.Core.UploadPublicFile({ file });
      const url = res?.file_url || res?.data?.file_url;
      if (!url) throw new Error('La imagen no se pudo guardar');
      await onCambio(url);
      toast.success('Foto del artículo guardada');
    } catch (err) {
      toast.error(err?.message || 'No se pudo guardar la foto');
    } finally {
      setSubiendo(false);
      e.target.value = '';
    }
  };

  return (
    <>
      <button
        type="button"
        onClick={() => inputRef.current?.click()}
        disabled={subiendo}
        title={articulo.foto_url ? 'Cambiar foto' : 'Añadir foto'}
        className="h-14 w-14 md:h-16 md:w-16 rounded-lg overflow-hidden border border-slate-200 bg-slate-100 flex items-center justify-center shrink-0 hover:border-indigo-400 transition-colors"
      >
        {subiendo ? (
          <Loader2 className="h-5 w-5 animate-spin text-slate-400" />
        ) : articulo.foto_url ? (
          <img src={articulo.foto_url} alt={articulo.nombre} className="h-full w-full object-cover" />
        ) : (
          <Package className="h-5 w-5 text-slate-300" />
        )}
      </button>
      <input ref={inputRef} type="file" accept="image/*" className="hidden" onChange={elegir} />
    </>
  );
}