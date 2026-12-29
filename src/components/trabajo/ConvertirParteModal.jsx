import React, { useState } from 'react';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { ArrowRightLeft, Loader2, Info } from 'lucide-react';
import { payloadAlbaranDesdeParte } from '@/lib/partes';
import { siguienteNumero } from '@/lib/numeracion';
import { useEmpresa } from '@/hooks/useEmpresa';
import { euros } from '@/lib/erp-config';

/** Convierte un parte de trabajo (interno) en un albarán para el cliente. */
export default function ConvertirParteModal({ open, parte, albaranes = [], onClose, onConvertir }) {
  const [creando, setCreando] = useState(false);
  const empresa = useEmpresa(parte?.company_id);
  const numero = siguienteNumero('albaran', albaranes, empresa);
  const lineas = parte?.lineas || [];
  const total = Number(parte?.total) || 0;

  const crear = async () => {
    if (!parte) return;
    setCreando(true);
    try {
      await onConvertir(payloadAlbaranDesdeParte(parte, numero));
    } finally {
      setCreando(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onClose}>
      <DialogContent className="w-full max-w-[95vw] md:max-w-lg">
        <DialogHeader>
          <DialogTitle className="text-xl flex items-center gap-2">
            <ArrowRightLeft className="h-5 w-5 text-indigo-600" />Convertir en albarán
          </DialogTitle>
        </DialogHeader>

        <div className="space-y-4 pt-1">
          <div className="rounded-xl bg-amber-50 border border-amber-200 p-4">
            <p className="text-xs text-amber-700">Parte de trabajo (interno)</p>
            <p className="font-semibold text-slate-800">{parte?.numero || '—'}</p>
            <p className="text-sm text-slate-600">
              {parte?.client_name || 'Sin cliente'} · {lineas.length} línea(s) · {euros(total)}
            </p>
          </div>

          <div className="rounded-xl border border-indigo-200 bg-indigo-50 p-4">
            <p className="text-xs text-indigo-700">Albarán que se creará</p>
            <p className="font-semibold text-slate-800">{numero}</p>
            <p className="text-sm text-slate-600">Mismas líneas, importes y cliente que el parte.</p>
          </div>

          <p className="flex items-start gap-2 text-xs text-slate-500">
            <Info className="h-4 w-4 shrink-0 text-slate-400" />
            El parte quedará marcado como convertido y sigue siendo interno. Solo el albarán se puede enviar al cliente.
          </p>

          <div className="flex justify-end gap-3">
            <Button variant="outline" onClick={onClose} disabled={creando}>Cancelar</Button>
            <Button onClick={crear} disabled={creando || !parte} className="bg-indigo-600 hover:bg-indigo-700 text-white gap-2">
              {creando ? <Loader2 className="h-4 w-4 animate-spin" /> : <ArrowRightLeft className="h-4 w-4" />}
              Crear albarán
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}