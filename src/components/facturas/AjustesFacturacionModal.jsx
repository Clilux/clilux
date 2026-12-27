import React, { useEffect, useState } from 'react';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Loader2 } from 'lucide-react';
import { toast } from 'sonner';
import { facturacion } from '@/lib/facturas';

/** Series, numeración de partida, cuenta de cobro y pie de las facturas. */
export default function AjustesFacturacionModal({ companyId, onClose }) {
  const [form, setForm] = useState(null);
  const [guardando, setGuardando] = useState(false);
  const [error, setError] = useState('');
  const anio = new Date().getFullYear();

  useEffect(() => {
    facturacion('config', { company_id: companyId })
      .then(c => setForm({
        serie: c.serie || '', serie_rectificativa: c.serie_rectificativa || '', iban: c.iban || '', pie: c.pie || '',
        inicio_ejercicio: c.inicio_ejercicio || anio, inicio_numero: c.inicio_numero || '',
      }))
      .catch(e => setError(e.message));
  }, [companyId, anio]);

  const poner = (campo) => (e) => setForm(p => ({ ...p, [campo]: e.target.value }));

  const guardar = async (e) => {
    e.preventDefault();
    setGuardando(true);
    setError('');
    try {
      await facturacion('config_guardar', { company_id: companyId, record: form });
      toast.success('Ajustes guardados');
      onClose();
    } catch (err) {
      setError(err.message);
      setGuardando(false);
    }
  };

  return (
    <Dialog open onOpenChange={onClose}>
      <DialogContent className="w-full max-w-[95vw] md:max-w-xl max-h-[92vh] overflow-y-auto">
        <DialogHeader><DialogTitle>Ajustes de facturación</DialogTitle></DialogHeader>
        {!form ? (
          !error && <div className="flex justify-center py-10"><Loader2 className="h-6 w-6 animate-spin text-slate-400" /></div>
        ) : (
          <form id="ajustes-facturacion" onSubmit={guardar} className="grid grid-cols-2 gap-4">
            <div>
              <Label htmlFor="a-serie">Serie de facturas</Label>
              <Input id="a-serie" required maxLength={10} value={form.serie} onChange={poner('serie')} className="mt-1" />
            </div>
            <div>
              <Label htmlFor="a-rect">Serie de rectificativas</Label>
              <Input id="a-rect" required maxLength={10} value={form.serie_rectificativa} onChange={poner('serie_rectificativa')} className="mt-1" />
            </div>
            <div className="col-span-2 rounded-lg bg-slate-50 p-3 grid grid-cols-2 gap-x-4 gap-y-2">
              <p className="col-span-2 text-sm text-slate-600">Si este año ya has facturado con otro programa en esta misma serie, indica por qué número ibas.</p>
              <div>
                <Label htmlFor="a-anio">Año</Label>
                <Input id="a-anio" type="number" value={form.inicio_ejercicio} onChange={poner('inicio_ejercicio')} className="mt-1 bg-white" />
              </div>
              <div>
                <Label htmlFor="a-num">Último número usado</Label>
                <Input id="a-num" type="number" min="0" value={form.inicio_numero} onChange={poner('inicio_numero')} placeholder="0" className="mt-1 bg-white" />
              </div>
            </div>
            <div className="col-span-2">
              <Label htmlFor="a-iban">IBAN para cobrar por transferencia</Label>
              <Input id="a-iban" value={form.iban} onChange={poner('iban')} placeholder="ES00 0000 0000 0000 0000 0000" className="mt-1" />
            </div>
            <div className="col-span-2">
              <Label htmlFor="a-pie">Pie de la factura</Label>
              <Textarea id="a-pie" rows={2} value={form.pie} onChange={poner('pie')} placeholder="Datos del Registro Mercantil, condiciones..." className="mt-1" />
            </div>
          </form>
        )}
        {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
        <div className="flex justify-end gap-2">
          <Button variant="outline" onClick={onClose}>Cancelar</Button>
          <Button type="submit" form="ajustes-facturacion" disabled={!form || guardando} className="bg-indigo-600 hover:bg-indigo-700 text-white">
            {guardando && <Loader2 className="animate-spin" />}Guardar
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}