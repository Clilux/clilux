import React, { useState } from 'react';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Loader2, Plus, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import { euros } from '@/lib/erp-config';
import { hoy } from '@/lib/finanzas';

/** Anotar el saldo de todas las cuentas en un mismo día. */
export default function SaldoBancoModal({ banco, onClose, onSave }) {
  const [fecha, setFecha] = useState(hoy());
  const [cuentas, setCuentas] = useState(() => {
    if (!banco?.cuentas?.length) return [{ nombre: '', saldo: '' }];
    // Un saldo de otro día no se da por bueno: se enseña como referencia.
    return banco.cuentas.map(c => ({ nombre: c.nombre, saldo: banco.fecha === hoy() ? c.saldo : '', antes: c.saldo }));
  });
  const [guardando, setGuardando] = useState(false);

  const set = (i, campo, valor) => setCuentas(cs => cs.map((c, idx) => (idx === i ? { ...c, [campo]: valor } : c)));
  const completo = fecha && fecha <= hoy() && cuentas.every(c => c.nombre.trim() && c.saldo !== '');

  const guardar = async () => {
    setGuardando(true);
    try {
      await onSave({ fecha, cuentas: cuentas.map(c => ({ nombre: c.nombre.trim(), saldo: Number(c.saldo) })) });
      toast.success('Saldo actualizado');
      onClose();
    } catch (e) {
      toast.error(e.message || 'No se pudo guardar el saldo');
      setGuardando(false);
    }
  };

  return (
    <Dialog open onOpenChange={onClose}>
      <DialogContent className="w-full max-w-[95vw] md:max-w-lg max-h-[92vh] overflow-y-auto">
        <DialogHeader><DialogTitle className="text-xl">Dinero en el banco</DialogTitle></DialogHeader>
        <div className="space-y-4">
          <div>
            <Label htmlFor="saldo-fecha">Saldo al final del día</Label>
            <Input id="saldo-fecha" type="date" max={hoy()} value={fecha} onChange={e => setFecha(e.target.value)} className="mt-1" />
            <p className="text-sm text-slate-500 mt-1">Los cobros y pagos que registres con fecha posterior se sumarán y restarán solos.</p>
          </div>
          <div className="space-y-2">
            {cuentas.map((c, i) => (
              <div key={i} className="flex gap-2">
                <Input aria-label="Cuenta" placeholder="Banco o cuenta" value={c.nombre} onChange={e => set(i, 'nombre', e.target.value)} />
                <Input aria-label="Saldo" type="number" step="0.01" placeholder={c.antes != null ? `Antes ${euros(c.antes)}` : 'Saldo'} value={c.saldo} onChange={e => set(i, 'saldo', e.target.value)} />
                <Button size="icon" variant="ghost" aria-label="Quitar cuenta" className="shrink-0 text-slate-500 hover:text-red-600" onClick={() => setCuentas(cs => cs.filter((_, idx) => idx !== i))}>
                  <Trash2 />
                </Button>
              </div>
            ))}
            <Button size="sm" variant="outline" onClick={() => setCuentas(cs => [...cs, { nombre: '', saldo: '' }])}><Plus />Añadir cuenta</Button>
          </div>
          <div className="flex items-center justify-between gap-3 border-t pt-3">
            <p className="font-semibold text-slate-800">Total {euros(cuentas.reduce((s, c) => s + (Number(c.saldo) || 0), 0))}</p>
            <div className="flex gap-2">
              <Button variant="outline" onClick={onClose}>Cancelar</Button>
              <Button disabled={!completo || guardando} onClick={guardar} className="bg-indigo-600 hover:bg-indigo-700 text-white">
                {guardando && <Loader2 className="animate-spin" />}Guardar
              </Button>
            </div>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}