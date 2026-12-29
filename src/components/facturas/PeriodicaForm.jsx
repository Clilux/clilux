import React, { useState } from 'react';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Loader2 } from 'lucide-react';
import LineasEditor from '@/components/erp/LineasEditor';
import Campo from '@/components/facturas/Campo';
import { FORMAS_PAGO } from '@/lib/erp-config';
import { FRECUENCIAS, REGIMENES } from '@/lib/facturas';
import { impuestosDe } from '@/lib/impuestos';

const MODOS = {
  borrador: 'Dejarla en borrador para revisarla',
  emitir: 'Emitirla directamente',
};

/** Alta y edición de una factura periódica (o de la propuesta de un contrato). */
export default function PeriodicaForm({ registro, onClose, clients = [], articulos = [], familias = [], empresa, onSave }) {
  const [form, setForm] = useState({
    client_id: registro?.client_id || '',
    frecuencia: registro?.frecuencia || 'mensual',
    proxima_fecha: registro?.proxima_fecha || '',
    fecha_fin: registro?.fecha_fin || '',
    modo: registro?.modo || 'borrador',
    regimen: registro?.regimen || 'general',
    mencion_exencion: registro?.mencion_exencion || '',
    forma_pago: registro?.forma_pago || 'transferencia',
    dias_vencimiento: registro?.dias_vencimiento ?? 30,
    observaciones: registro?.observaciones || '',
    contrato_id: registro?.contrato_id || '',
    lineas: registro?.lineas || [],
  });
  const [guardando, setGuardando] = useState(false);
  const [error, setError] = useState('');
  const poner = (campo, valor) => setForm(p => ({ ...p, [campo]: valor }));
  const cliente = clients.find(c => c.id === form.client_id);

  const guardar = async () => {
    setGuardando(true);
    setError('');
    try {
      await onSave(form, registro?.id);
      onClose();
    } catch (e) {
      setError(e.message);
      setGuardando(false);
    }
  };

  const Lista = ({ id, campo, opciones, disabled }) => (
    <Select value={form[campo]} onValueChange={v => poner(campo, v)} disabled={disabled}>
      <SelectTrigger id={id}><SelectValue placeholder="Seleccionar" /></SelectTrigger>
      <SelectContent>{Object.entries(opciones).map(([k, v]) => <SelectItem key={k} value={k}>{v}</SelectItem>)}</SelectContent>
    </Select>
  );

  return (
    <Dialog open onOpenChange={onClose}>
      <DialogContent className="flex h-[94vh] max-h-[94vh] w-[97vw] max-w-[1300px] flex-col gap-0 overflow-hidden p-0">
        <DialogHeader className="shrink-0 border-b border-slate-200 px-4 sm:px-6 py-4 pr-14 text-left">
          <DialogTitle className="text-xl">
            {registro?.id ? 'Editar factura periódica' : 'Nueva factura periódica'}
            {registro?.contrato_numero && ` · Contrato ${registro.contrato_numero}`}
          </DialogTitle>
        </DialogHeader>

        <div className="flex-1 space-y-5 overflow-y-auto px-4 sm:px-6 py-5">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <Campo id="p-cliente" label="Cliente" className="sm:col-span-2">
              {Lista({ id: 'p-cliente', campo: 'client_id', opciones: Object.fromEntries(clients.map(c => [c.id, c.name])), disabled: !!registro?.contrato_id })}
            </Campo>
            <Campo id="p-frecuencia" label="Se factura cada">
              {Lista({ id: 'p-frecuencia', campo: 'frecuencia', opciones: FRECUENCIAS })}
            </Campo>
            <Campo id="p-proxima" label="Próxima factura">
              <Input id="p-proxima" type="date" value={form.proxima_fecha} onChange={e => poner('proxima_fecha', e.target.value)} />
            </Campo>
            <Campo id="p-modo" label="Cuando llegue la fecha" className="sm:col-span-2" ayuda={form.modo === 'emitir' ? 'Recibirá número y ya no se podrá modificar. No se envía al cliente automáticamente.' : ''}>
              {Lista({ id: 'p-modo', campo: 'modo', opciones: MODOS })}
            </Campo>
            <Campo id="p-fin" label="Termina el" ayuda="Vacío si no tiene fin">
              <Input id="p-fin" type="date" value={form.fecha_fin} onChange={e => poner('fecha_fin', e.target.value)} />
            </Campo>
            <Campo id="p-dias" label="Días para cobrar">
              <Input id="p-dias" type="number" min="0" value={form.dias_vencimiento} onChange={e => poner('dias_vencimiento', e.target.value)} />
            </Campo>
            <Campo id="p-regimen" label="Tipo de operación" className="sm:col-span-2">
              {Lista({ id: 'p-regimen', campo: 'regimen', opciones: REGIMENES })}
            </Campo>
            <Campo id="p-pago" label="Forma de pago" className="sm:col-span-2">
              {Lista({ id: 'p-pago', campo: 'forma_pago', opciones: { ...FORMAS_PAGO, confirming: 'Confirming', pagare: 'Pagaré' } })}
            </Campo>
            {form.regimen === 'exenta' && (
              <Campo id="p-exencion" label="Motivo legal de la exención" className="sm:col-span-2 lg:col-span-4">
                <Input id="p-exencion" value={form.mencion_exencion} onChange={e => poner('mencion_exencion', e.target.value)} />
              </Campo>
            )}
          </div>

          <div>
            <LineasEditor
              lineas={form.lineas}
              onChange={l => poner('lineas', l)}
              regimen={form.regimen}
              impuestos={impuestosDe(empresa)}
              articulos={articulos}
              familias={familias}
              clienteTarifas={Array.isArray(cliente?.tarifas) ? cliente.tarifas : []}
            />
            <p className="text-sm text-slate-500 mt-2">
              En el concepto puedes escribir {'{mes}'}, {'{trimestre}'} o {'{año}'} y se rellenan solos en cada factura.
            </p>
          </div>

          <Campo id="p-obs" label="Observaciones (salen en la factura)">
            <Textarea id="p-obs" rows={2} value={form.observaciones} onChange={e => poner('observaciones', e.target.value)} />
          </Campo>
        </div>

        <div className="flex shrink-0 flex-wrap items-center justify-end gap-2 border-t border-slate-200 bg-white px-4 sm:px-6 py-3">
          {error && <p role="alert" className="mr-auto text-sm text-red-700">{error}</p>}
          <Button variant="outline" onClick={onClose}>Cancelar</Button>
          <Button onClick={guardar} disabled={guardando} className="bg-indigo-600 hover:bg-indigo-700 text-white">
            {guardando && <Loader2 className="animate-spin" />}Guardar
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}