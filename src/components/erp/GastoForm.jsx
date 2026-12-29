import React, { useState } from 'react';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Switch } from '@/components/ui/switch';
import { Textarea } from '@/components/ui/textarea';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Loader2 } from 'lucide-react';
import { toast } from 'sonner';
import SelectorImpuesto from '@/components/erp/SelectorImpuesto';
import { GASTOS, METODOS_PAGO, estadoCompra, hoy, round2, sumaPagos } from '@/lib/finanzas';
import { euros } from '@/lib/erp-config';

/** Alta y edición de un gasto. Los pagos parciales se llevan en su propia ventana. */
export default function GastoForm({ gasto, empresa, onClose, onSave }) {
  const pagosPrevios = gasto?.pagos || [];
  const [form, setForm] = useState({
    concepto: gasto?.concepto || '',
    categoria: gasto?.categoria || '',
    proveedor_nombre: gasto?.proveedor_nombre || '',
    proveedor_cif: gasto?.proveedor_cif || '',
    num_factura: gasto?.num_factura || '',
    iva_deducible: gasto?.iva_deducible !== false,
    fecha: gasto?.fecha || hoy(),
    fecha_pago: gasto?.fecha_pago || '',
    total: gasto?.total ?? '',
    impuesto: gasto?.impuesto || 'IVA',
    iva: gasto?.iva ?? 0,
    notas: gasto?.notas || '',
  });
  const [pagado, setPagado] = useState(false);
  const [metodo, setMetodo] = useState('Domiciliación');
  const [saving, setSaving] = useState(false);

  const set = (campo) => (e) => setForm(p => ({ ...p, [campo]: e.target.value }));
  const total = round2(form.total);
  const subtotal = round2(total / (1 + (Number(form.iva) || 0) / 100));
  const valido = form.concepto.trim() && form.categoria && form.fecha && total > 0;

  const guardar = async (e) => {
    e.preventDefault();
    if (!valido) return;
    const pagos = pagado ? [{ fecha: form.fecha, importe: total, metodo, nota: '' }] : pagosPrevios;
    setSaving(true);
    try {
      await onSave({
        ...form,
        concepto: form.concepto.trim(),
        fecha_pago: form.fecha_pago || null,
        iva: Number(form.iva) || 0,
        total,
        subtotal,
        pagos,
        importe_pagado: sumaPagos(pagos),
        estado: estadoCompra({ total, pagos }),
      });
      onClose();
    } catch (err) {
      toast.error(err.message || 'No se pudo guardar el gasto');
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open onOpenChange={onClose}>
      <DialogContent className="w-full max-w-[95vw] md:max-w-xl max-h-[92vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{gasto ? 'Editar gasto' : 'Nuevo gasto'}</DialogTitle>
        </DialogHeader>

        <form onSubmit={guardar} className="grid grid-cols-2 gap-3">
          <div className="col-span-2 sm:col-span-1">
            <Label>Tipo de gasto *</Label>
            <Select
              value={form.categoria}
              onValueChange={v => setForm(p => ({ ...p, categoria: v, impuesto: 'IVA', iva: GASTOS[v].iva }))}
            >
              <SelectTrigger className="mt-1"><SelectValue placeholder="Seleccionar..." /></SelectTrigger>
              <SelectContent>
                {Object.entries(GASTOS).map(([k, v]) => <SelectItem key={k} value={k}>{v.label}</SelectItem>)}
              </SelectContent>
            </Select>
          </div>
          <div className="col-span-2 sm:col-span-1">
            <Label htmlFor="gasto-pagado-a">Pagado a</Label>
            <Input id="gasto-pagado-a" value={form.proveedor_nombre} onChange={set('proveedor_nombre')} placeholder="Compañía, trabajador..." className="mt-1" />
          </div>
          <div className="col-span-2">
            <Label htmlFor="gasto-concepto">Concepto *</Label>
            <Input id="gasto-concepto" value={form.concepto} onChange={set('concepto')} placeholder="Ej: recibo de luz de noviembre" className="mt-1" />
          </div>
          <div>
            <Label htmlFor="gasto-total">Importe total (€) *</Label>
            <Input id="gasto-total" type="number" min="0" step="0.01" value={form.total} onChange={set('total')} className="mt-1" />
          </div>
          <div>
            <Label htmlFor="gasto-iva">Impuesto incluido</Label>
            <SelectorImpuesto id="gasto-iva" empresa={empresa} impuesto={form.impuesto} iva={form.iva} onChange={v => setForm(p => ({ ...p, ...v }))} />
            <p className="text-xs text-slate-500 mt-1">Sin impuesto: {euros(subtotal)}</p>
          </div>
          <div>
            <Label htmlFor="gasto-fecha">Fecha *</Label>
            <Input id="gasto-fecha" type="date" value={form.fecha} onChange={set('fecha')} className="mt-1" />
          </div>
          <div>
            <Label htmlFor="gasto-fecha-pago">Pagar antes de</Label>
            <Input id="gasto-fecha-pago" type="date" value={form.fecha_pago} onChange={set('fecha_pago')} className="mt-1" />
          </div>

          {form.categoria && !['nominas', 'impuestos'].includes(form.categoria) && (
            <>
              <div>
                <Label htmlFor="gasto-factura">Nº de factura</Label>
                <Input id="gasto-factura" value={form.num_factura} onChange={set('num_factura')} className="mt-1" />
              </div>
              <div>
                <Label htmlFor="gasto-nif">NIF del proveedor</Label>
                <Input id="gasto-nif" value={form.proveedor_cif} onChange={set('proveedor_cif')} className="mt-1" />
              </div>
              {Number(form.iva) > 0 && form.impuesto === 'IVA' && (
                <div className="col-span-2 flex items-center gap-3">
                  <Switch id="gasto-deducible" checked={form.iva_deducible} onCheckedChange={v => setForm(p => ({ ...p, iva_deducible: v }))} />
                  <Label htmlFor="gasto-deducible" className="cursor-pointer">El IVA de este gasto se puede deducir</Label>
                </div>
              )}
            </>
          )}

          {pagosPrevios.length === 0 && (
            <div className="col-span-2 rounded-xl border border-slate-200 p-3 flex items-center gap-3 flex-wrap min-h-[62px]">
              <Switch id="gasto-pagado" checked={pagado} onCheckedChange={setPagado} />
              <Label htmlFor="gasto-pagado" className="flex-1 cursor-pointer">Ya está pagado</Label>
              {pagado && (
                <Select value={metodo} onValueChange={setMetodo}>
                  <SelectTrigger className="w-44"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    {METODOS_PAGO.map(m => <SelectItem key={m} value={m}>{m}</SelectItem>)}
                  </SelectContent>
                </Select>
              )}
            </div>
          )}

          <div className="col-span-2">
            <Label htmlFor="gasto-notas">Notas</Label>
            <Textarea id="gasto-notas" value={form.notas} onChange={set('notas')} rows={2} className="mt-1" />
          </div>

          <div className="col-span-2 flex justify-end gap-2 pt-1">
            <Button type="button" variant="outline" onClick={onClose}>Cancelar</Button>
            <Button type="submit" disabled={!valido || saving} className="bg-indigo-600 hover:bg-indigo-700 text-white">
              {saving && <Loader2 className="h-4 w-4 animate-spin" />}Guardar
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}