import React, { useState } from 'react';
import { base44 } from '@/api/base44Client';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { toast } from 'sonner';
import { Upload } from 'lucide-react';

/** Fondo y textos fijos de los presupuestos, albaranes y facturas en PDF. */
export default function FormatoDocumentosFields({ form, update }) {
  const [subiendo, setSubiendo] = useState(false);

  const subirFondo = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setSubiendo(true);
    try {
      const { file_url } = await base44.integrations.Core.UploadPublicFile({ file });
      update('fondo_documentos_url', file_url);
    } catch (err) {
      toast.error('Error al subir el fondo: ' + (err?.message || ''));
    } finally {
      setSubiendo(false);
    }
  };

  return (
    <div className="mt-6 pt-6 border-t border-slate-200 space-y-4">
      <div>
        <h4 className="font-semibold text-slate-800">Formato de los documentos</h4>
        <p className="text-sm text-slate-500">Se aplica a los presupuestos, albaranes y facturas en PDF.</p>
      </div>
      <div className="flex items-center gap-4">
        {form.fondo_documentos_url && (
          <img src={form.fondo_documentos_url} alt="Fondo de los documentos" className="w-16 aspect-[210/297] object-cover rounded border border-slate-200" />
        )}
        <div>
          <Label className="text-xs">Fondo de página</Label>
          <p className="text-[11px] text-slate-500 mb-1">Imagen JPG o PNG en vertical, tamaño A4. Se sube a almacenamiento público.</p>
          <div className="flex gap-4 text-sm">
            <label className="inline-flex items-center gap-2 cursor-pointer text-blue-600 hover:text-blue-700">
              <Upload className="h-4 w-4" />
              {subiendo ? 'Subiendo...' : 'Cambiar fondo'}
              <input type="file" accept="image/png,image/jpeg" onChange={subirFondo} className="hidden" disabled={subiendo} />
            </label>
            {form.fondo_documentos_url && (
              <button type="button" onClick={() => update('fondo_documentos_url', '')} className="text-red-600 hover:text-red-700">Quitar</button>
            )}
          </div>
        </div>
      </div>
      <div>
        <Label className="text-xs">Acreditación</Label>
        <Input value={form.acreditacion} onChange={(e) => update('acreditacion', e.target.value)} placeholder="Ej.: Empresa Autorizada RITE" className="h-9 mt-1" />
      </div>
      <div>
        <Label className="text-xs">Información del presupuesto (una condición por línea)</Label>
        <Textarea value={form.condiciones_presupuesto} onChange={(e) => update('condiciones_presupuesto', e.target.value)} rows={7} className="mt-1" />
      </div>
      <div>
        <Label className="text-xs">Texto legal al pie de cada página</Label>
        <Textarea value={form.aviso_legal} onChange={(e) => update('aviso_legal', e.target.value)} rows={4} className="mt-1" />
      </div>
    </div>
  );
}