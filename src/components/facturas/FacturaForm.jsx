import React, { useEffect, useState } from 'react';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Loader2 } from 'lucide-react';
import LineasEditor from '@/components/erp/LineasEditor';
import { ESTADOS_COBRO, fechaVencimiento } from '@/lib/finanzas';
import { FORMAS_PAGO, IVA_DEFECTO, calcTotales } from '@/lib/erp-config';

const hoy = () => new Date().toISOString().slice(0, 10);

const inicial = (numero) => ({
  numero,
  fecha: hoy(),
  fecha_cobro: fechaVencimiento(hoy(), 30),
  client_id: '',
  forma_pago: 'transferencia',
  estado_cobro: 'pendiente',
  iva: IVA_DEFECTO,
  notas: '',
  lineas: [],
});

/** Alta y edición de una factura de venta. */
export default function FacturaForm({ open, onClose, registro, numero, clients = [], articulos = [], familias = [], onSave }) {
  const [form, setForm] = useState(inicial(numero));
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open) return;
    if (registro) {
      setForm({
        ...inicial(registro.numero || numero),
        ...registro,
        iva: registro.iva ?? IVA_DEFECTO,
        lineas: registro.lineas || [],
        estado_cobro: registro.estado_cobro || 'pendiente',
      });
    } else {
      setForm(inicial(numero));
    }
  }, [open, registro, numero]);

  const cliente = clients.find(c => c.id === form.client_id);
  const lineasOk = form.lineas.some(l => (l.concepto || '').trim());
  const puedeGuardar = !!form.client_id && lineasOk;

  const guardar = async () => {
    setSaving(true);
    try {
      const t = calcTotales(form.lineas, form.iva);
      const record = {
        numero: form.numero,
        fecha: form.fecha,
        fecha_cobro: form.fecha_cobro || null,
        client_id: form.client_id,
        cliente_nombre: cliente?.name || form.cliente_nombre || '',
        client_email: cliente?.email || form.client_email || '',
        lineas: form.lineas.map(l => ({
          ...l,
          unidad: l.unidad || 'ud',
          cantidad: Number(l.cantidad) || 0,
          precio_unitario: Number(l.precio_unitario) || 0,
          descuento: Number(l.descuento) || 0,
          total: Math.round((Number(l.cantidad) || 0) * (Number(l.precio_unitario) || 0) * (1 - (Number(l.descuento) || 0) / 100) * 100) / 100,
        })),
        subtotal: t.subtotal,
        iva: Number(form.iva) || 0,
        total: t.total,
        forma_pago: form.forma_pago,
        estado_cobro: form.estado_cobro,
        notas: form.notas,
        observaciones: form.notas,
        status: form.estado_cobro === 'cobrada' ? 'pagada' : 'emitida',
      };
      await onSave(record, registro?.id);
      onClose();
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onClose}>
      <DialogContent className="flex h-[94vh] max-h-[94vh] w-[97vw] max-w-[1500px] flex-col gap-0 overflow-hidden p-0">
        <DialogHeader className="shrink-0 border-b border-slate-200 px-6 py-4 pr-14">
          <DialogTitle className="text-xl">{registro ? 'Editar factura' : 'Nueva factura'}</DialogTitle>
        </DialogHeader>

        <div className="flex-1 space-y-4 overflow-y-auto px-6 py-5">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-5">
            <div>
              <Label>Número</Label>
              <Input value={form.numero || ''} onChange={e => setForm(p => ({ ...p, numero: e.target.value }))} className="mt-1" />
            </div>
            <div>
              <Label>Fecha</Label>
              <Input
                type="date"
                value={form.fecha || ''}
                onChange={e => {
                  const f = e.target.value;
                  setForm(p => ({ ...p, fecha: f, fecha_cobro: p.fecha_cobro || fechaVencimiento(f, 30) }));
                }}
                className="mt-1"
              />
            </div>
            <div>
              <Label>Fecha de cobro</Label>
              <Input type="date" value={form.fecha_cobro || ''} onChange={e => setForm(p => ({ ...p, fecha_cobro: e.target.value }))} className="mt-1" />
            </div>
            <div className="sm:col-span-2">
              <Label>Cliente *</Label>
              <Select value={form.client_id || ''} onValueChange={v => setForm(p => ({ ...p, client_id: v }))}>
                <SelectTrigger className="mt-1"><SelectValue placeholder="Seleccionar cliente..." /></SelectTrigger>
                <SelectContent>
                  {clients.map(c => <SelectItem key={c.id} value={c.id}>{c.name}</SelectItem>)}
                </SelectContent>
              </Select>
            </div>
            <div>
              <Label>Estado de cobro</Label>
              <Select value={form.estado_cobro} onValueChange={v => setForm(p => ({ ...p, estado_cobro: v }))}>
                <SelectTrigger className="mt-1"><SelectValue /></SelectTrigger>
                <SelectContent>
                  {Object.entries(ESTADOS_COBRO).map(([k, v]) => <SelectItem key={k} value={k}>{v.label}</SelectItem>)}
                </SelectContent>
              </Select>
            </div>
            <div>
              <Label>Forma de pago</Label>
              <Select value={form.forma_pago} onValueChange={v => setForm(p => ({ ...p, forma_pago: v }))}>
                <SelectTrigger className="mt-1"><SelectValue /></SelectTrigger>
                <SelectContent>
                  {Object.entries(FORMAS_PAGO).map(([k, v]) => <SelectItem key={k} value={k}>{v.label}</SelectItem>)}
                  <SelectItem value="confirming">Confirming</SelectItem>
                  <SelectItem value="pagare">Pagaré</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div>
              <Label>IVA (%)</Label>
              <Input type="number" min="0" step="0.5" value={form.iva} onChange={e => setForm(p => ({ ...p, iva: e.target.value }))} className="mt-1" />
            </div>
          </div>

          <LineasEditor
            lineas={form.lineas}
            onChange={l => setForm(p => ({ ...p, lineas: l }))}
            iva={form.iva}
            articulos={articulos}
            familias={familias}
            clienteTarifas={Array.isArray(cliente?.tarifas) ? cliente.tarifas : []}
          />

          <div>
            <Label>Notas</Label>
            <textarea
              className="w-full mt-1 rounded-md border border-input bg-background px-3 py-2 text-sm min-h-[70px] resize-none"
              value={form.notas || ''}
              onChange={e => setForm(p => ({ ...p, notas: e.target.value }))}
              placeholder="Observaciones..."
            />
          </div>
        </div>

        <div className="flex shrink-0 items-center justify-end gap-3 border-t border-slate-200 bg-white px-6 py-3">
          {!puedeGuardar && (
            <p className="mr-auto text-xs text-slate-400">
              {!form.client_id ? 'Selecciona un cliente para guardar.' : 'Añade al menos una línea a la factura.'}
            </p>
          )}
          <Button variant="outline" onClick={onClose}>Cancelar</Button>
          <Button onClick={guardar} disabled={!puedeGuardar || saving} className="bg-indigo-600 hover:bg-indigo-700 text-white">
            {saving ? <Loader2 className="h-4 w-4 mr-2 animate-spin" /> : null}
            {registro ? 'Guardar cambios' : 'Crear factura'}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}