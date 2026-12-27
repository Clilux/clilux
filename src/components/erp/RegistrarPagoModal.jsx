import React, { useEffect, useState } from 'react';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Plus, Trash2, Loader2, Banknote } from 'lucide-react';
import { METODOS_PAGO, pagadoDe, round2 } from '@/lib/finanzas';
import { euros } from '@/lib/erp-config';

const hoy = () => new Date().toISOString().slice(0, 10);

/**
 * Registro de pagos de un documento: sirve tanto para los cobros de una
 * factura de venta como para los pagos de una factura de compra.
 */
export default function RegistrarPagoModal({ open, onClose, titulo, total, pagos = [], tipo = 'cobro', onSave }) {
  const [lista, setLista] = useState([]);
  const [nuevo, setNuevo] = useState({ fecha: hoy(), importe: '', metodo: 'Transferencia', nota: '' });
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open) return;
    setLista(Array.isArray(pagos) ? pagos : []);
    setNuevo({ fecha: hoy(), importe: '', metodo: 'Transferencia', nota: '' });
  }, [open, pagos]);

  const pagado = pagadoDe({ pagos: lista });
  const pendiente = round2(Math.max(0, (Number(total) || 0) - pagado));
  // Tras un abono puede haberse cobrado de más: la devolución se apunta en negativo.
  const devolver = tipo === 'cobro' ? round2(Math.max(0, pagado - (Number(total) || 0))) : 0;

  const add = () => {
    const importe = Number(nuevo.importe);
    if (!importe) return;
    setLista(p => [...p, { ...nuevo, importe: round2(importe) }]);
    setNuevo({ fecha: hoy(), importe: '', metodo: nuevo.metodo, nota: '' });
  };

  const quitar = (i) => setLista(p => p.filter((_, idx) => idx !== i));

  const guardar = async () => {
    setSaving(true);
    try {
      await onSave(lista);
      onClose();
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onClose}>
      <DialogContent className="w-full max-w-[95vw] md:max-w-xl max-h-[92vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="text-lg flex items-center gap-2">
            <Banknote className="h-5 w-5 text-emerald-600" />
            {tipo === 'cobro' ? 'Cobros' : 'Pagos'} · {titulo || ''}
          </DialogTitle>
        </DialogHeader>

        <div className="space-y-4">
          <div className="grid grid-cols-3 gap-2 text-center">
            <div className="rounded-xl bg-slate-50 p-2">
              <p className="text-[11px] text-slate-500">Total</p>
              <p className="font-semibold text-slate-800">{euros(total)}</p>
            </div>
            <div className="rounded-xl bg-emerald-50 p-2">
              <p className="text-[11px] text-emerald-700">{tipo === 'cobro' ? 'Cobrado' : 'Pagado'}</p>
              <p className="font-semibold text-emerald-700">{euros(pagado)}</p>
            </div>
            <div className="rounded-xl bg-amber-50 p-2">
              <p className="text-[11px] text-amber-700">Pendiente</p>
              <p className="font-semibold text-amber-700">{euros(pendiente)}</p>
            </div>
          </div>

          {lista.length > 0 && (
            <div className="rounded-xl border border-slate-200 overflow-hidden">
              {lista.map((p, i) => (
                <div key={i} className="flex items-center gap-2 px-3 py-2 border-b border-slate-100 last:border-0 text-sm">
                  <span className="w-24 shrink-0 text-slate-500">{p.fecha || '—'}</span>
                  <span className="flex-1 min-w-0 truncate text-slate-700">{p.metodo || '—'}{p.nota ? ` · ${p.nota}` : ''}</span>
                  <span className="font-medium text-slate-800">{euros(p.importe)}</span>
                  <Button size="sm" variant="ghost" className="h-7 w-7 p-0 text-slate-300 hover:text-red-500" onClick={() => quitar(i)}>
                    <Trash2 className="h-3.5 w-3.5" />
                  </Button>
                </div>
              ))}
            </div>
          )}

          <div className="rounded-xl border border-slate-200 p-3 space-y-2">
            <p className="text-xs font-semibold text-slate-500">Añadir {tipo === 'cobro' ? 'cobro' : 'pago'}</p>
            <div className="grid grid-cols-2 gap-2">
              <div>
                <Label className="text-xs">Fecha</Label>
                <Input type="date" value={nuevo.fecha} onChange={e => setNuevo(p => ({ ...p, fecha: e.target.value }))} className="mt-1" />
              </div>
              <div>
                <Label className="text-xs">Importe (€)</Label>
                <Input type="number" min={devolver ? undefined : '0'} step="0.01" value={nuevo.importe} onChange={e => setNuevo(p => ({ ...p, importe: e.target.value }))} placeholder={String(pendiente || '')} className="mt-1" />
              </div>
              <div>
                <Label className="text-xs">Método</Label>
                <Select value={nuevo.metodo} onValueChange={v => setNuevo(p => ({ ...p, metodo: v }))}>
                  <SelectTrigger className="mt-1"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    {METODOS_PAGO.map(m => <SelectItem key={m} value={m}>{m}</SelectItem>)}
                  </SelectContent>
                </Select>
              </div>
              <div>
                <Label className="text-xs">Nota</Label>
                <Input value={nuevo.nota} onChange={e => setNuevo(p => ({ ...p, nota: e.target.value }))} placeholder="Opcional" className="mt-1" />
              </div>
            </div>
            <div className="flex items-center justify-between gap-2">
              {devolver > 0 && (
                <Button variant="ghost" size="sm" className="text-xs text-red-700" onClick={() => setNuevo(p => ({ ...p, importe: String(-devolver), nota: 'Devolución' }))}>
                  Registrar devolución ({euros(devolver)})
                </Button>
              )}
              {pendiente > 0 && (
                <Button variant="ghost" size="sm" className="text-xs text-indigo-600" onClick={() => setNuevo(p => ({ ...p, importe: String(pendiente) }))}>
                  Usar el pendiente ({euros(pendiente)})
                </Button>
              )}
              <Button onClick={add} disabled={!Number(nuevo.importe)} className="ml-auto bg-indigo-600 hover:bg-indigo-700 text-white gap-1">
                <Plus className="h-4 w-4" />Añadir
              </Button>
            </div>
          </div>

          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={onClose}>Cancelar</Button>
            <Button onClick={guardar} disabled={saving} className="bg-emerald-600 hover:bg-emerald-700 text-white">
              {saving ? <Loader2 className="h-4 w-4 mr-1 animate-spin" /> : null}Guardar
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}