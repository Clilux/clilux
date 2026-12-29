import React, { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Loader2 } from 'lucide-react';
import LineasEditor from '@/components/erp/LineasEditor';
import Campo from '@/components/facturas/Campo';
import { fechaVencimiento, hoy } from '@/lib/finanzas';
import { FORMAS_PAGO } from '@/lib/erp-config';
import { REGIMENES, facturacion } from '@/lib/facturas';
import { impuestosDe } from '@/lib/impuestos';

/** Alta y edición del borrador de una factura (o de una rectificativa). */
export default function FacturaForm({ registro, onClose, clients = [], articulos = [], familias = [], empresa, onSave }) {
  const rectificativa = registro?.tipo === 'rectificativa';
  const [form, setForm] = useState({
    client_id: registro?.client_id || '',
    fecha: registro?.fecha || hoy(),
    fecha_operacion: registro?.fecha_operacion || '',
    fecha_cobro: registro ? registro.fecha_cobro || '' : fechaVencimiento(hoy(), 30),
    forma_pago: registro?.forma_pago || 'transferencia',
    iban: registro?.iban || '',
    regimen: registro?.regimen || 'general',
    mencion_exencion: registro?.mencion_exencion || '',
    observaciones: registro?.observaciones || '',
    notas: registro?.notas || '',
    lineas: registro?.lineas || [],
  });
  const [guardando, setGuardando] = useState('');
  const [error, setError] = useState('');

  const poner = (campo, valor) => setForm(p => ({ ...p, [campo]: valor }));
  const cliente = clients.find(c => c.id === form.client_id);
  const companyId = cliente?.company_id || empresa?.company_id;
  const { data: ajustes } = useQuery({
    queryKey: ['erp-ajustes', companyId],
    queryFn: () => facturacion('ajustes', { company_id: companyId }),
    enabled: !!companyId && !rectificativa,
  });
  const cuentas = ajustes?.cuentas || [];
  const plazo = form.fecha_cobro ? Math.round((new Date(form.fecha_cobro) - new Date(form.fecha)) / 86400000) : 0;

  const guardar = async (emitir) => {
    if (!form.client_id) { setError('Selecciona un cliente'); return; }
    if (!form.lineas.some(l => (l.concepto || '').trim())) { setError('Añade al menos una línea con concepto'); return; }
    setGuardando(emitir ? 'emitir' : 'borrador');
    setError('');
    try {
      await onSave(form, registro?.id, emitir);
      onClose();
    } catch (e) {
      setError(e.message);
      setGuardando('');
    }
  };

  return (
    <Dialog open onOpenChange={onClose}>
      <DialogContent className="flex h-[94vh] max-h-[94vh] w-[97vw] max-w-[1500px] flex-col gap-0 overflow-hidden p-0">
        <DialogHeader className="shrink-0 border-b border-slate-200 px-4 sm:px-6 py-4 pr-14 text-left">
          <DialogTitle className="text-xl">
            {rectificativa ? `Rectificativa de la ${registro.rectifica_numero}` : registro ? 'Editar borrador' : 'Nueva factura'}
          </DialogTitle>
        </DialogHeader>

        <div className="flex-1 space-y-5 overflow-y-auto px-4 sm:px-6 py-5">
          {rectificativa && (
            <p className="text-sm text-slate-700 bg-violet-50 rounded-lg px-3 py-2">
              Las cantidades van en negativo porque se restan de la factura original. Deja solo lo que quieras abonar.
            </p>
          )}

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <Campo id="f-cliente" label="Cliente" className="sm:col-span-2">
              <Select value={form.client_id} onValueChange={v => poner('client_id', v)} disabled={rectificativa}>
                <SelectTrigger id="f-cliente"><SelectValue placeholder="Seleccionar cliente" /></SelectTrigger>
                <SelectContent>{clients.map(c => <SelectItem key={c.id} value={c.id}>{c.name}</SelectItem>)}</SelectContent>
              </Select>
            </Campo>
            <Campo id="f-fecha" label="Fecha de la factura">
              <Input id="f-fecha" type="date" max={hoy()} value={form.fecha} onChange={e => poner('fecha', e.target.value)} />
            </Campo>
            <Campo id="f-operacion" label="Fecha del trabajo" ayuda="Solo si es distinta de la factura">
              <Input id="f-operacion" type="date" value={form.fecha_operacion} onChange={e => poner('fecha_operacion', e.target.value)} />
            </Campo>
            <Campo id="f-regimen" label="Tipo de operación" className="sm:col-span-2" ayuda={form.regimen === 'isp' ? 'Obras de construcción o rehabilitación para otra empresa: el IVA lo declara el cliente.' : ''}>
              <Select value={form.regimen} onValueChange={v => poner('regimen', v)} disabled={rectificativa}>
                <SelectTrigger id="f-regimen"><SelectValue /></SelectTrigger>
                <SelectContent>{Object.entries(REGIMENES).map(([k, v]) => <SelectItem key={k} value={k}>{v}</SelectItem>)}</SelectContent>
              </Select>
            </Campo>
            {!rectificativa && (
              <>
                <Campo id="f-vence" label="Vencimiento" ayuda={plazo > 60 ? 'Entre empresas, la ley limita el plazo a 60 días.' : ''}>
                  <Input id="f-vence" type="date" min={form.fecha} value={form.fecha_cobro} onChange={e => poner('fecha_cobro', e.target.value)} />
                </Campo>
                <Campo id="f-pago" label="Forma de pago">
                  <Select value={form.forma_pago} onValueChange={v => poner('forma_pago', v)}>
                    <SelectTrigger id="f-pago"><SelectValue /></SelectTrigger>
                    <SelectContent>
                      {Object.entries(FORMAS_PAGO).map(([k, v]) => <SelectItem key={k} value={k}>{v}</SelectItem>)}
                      <SelectItem value="confirming">Confirming</SelectItem>
                      <SelectItem value="pagare">Pagaré</SelectItem>
                    </SelectContent>
                  </Select>
                </Campo>
                {form.forma_pago === 'transferencia' && cuentas.length > 0 && (
                  <Campo id="f-cuenta" label="Cuenta para cobrar" className="sm:col-span-2">
                    <Select value={form.iban || ajustes.iban} onValueChange={v => poner('iban', v)}>
                      <SelectTrigger id="f-cuenta"><SelectValue placeholder="Elegir cuenta" /></SelectTrigger>
                      <SelectContent>{cuentas.map(c => <SelectItem key={c.iban} value={c.iban}>{`${c.nombre} · ${c.iban}`}</SelectItem>)}</SelectContent>
                    </Select>
                  </Campo>
                )}
              </>
            )}
            {form.regimen === 'exenta' && (
              <Campo id="f-exencion" label="Motivo legal de la exención" className="sm:col-span-2 lg:col-span-4">
                <Input id="f-exencion" value={form.mencion_exencion} onChange={e => poner('mencion_exencion', e.target.value)} placeholder="Ej: Entrega intracomunitaria, artículo 25 de la Ley 37/1992" />
              </Campo>
            )}
          </div>

          <LineasEditor
            lineas={form.lineas}
            onChange={l => poner('lineas', l)}
            regimen={form.regimen}
            impuestos={impuestosDe(empresa)}
            articulos={articulos}
            familias={familias}
            clienteTarifas={Array.isArray(cliente?.tarifas) ? cliente.tarifas : []}
          />

          <div className="grid gap-4 md:grid-cols-2">
            <Campo id="f-obs" label="Observaciones (salen en la factura)">
              <Textarea id="f-obs" rows={2} value={form.observaciones} onChange={e => poner('observaciones', e.target.value)} />
            </Campo>
            <Campo id="f-notas" label="Notas internas (no las ve el cliente)">
              <Textarea id="f-notas" rows={2} value={form.notas} onChange={e => poner('notas', e.target.value)} />
            </Campo>
          </div>
        </div>

        <div className="flex shrink-0 flex-wrap items-center justify-end gap-2 border-t border-slate-200 bg-white px-4 sm:px-6 py-3">
          {error && <p role="alert" className="mr-auto text-sm text-red-700">{error}</p>}
          <Button variant="outline" onClick={onClose}>Cancelar</Button>
          <Button variant="outline" onClick={() => guardar(false)} disabled={!!guardando}>
            {guardando === 'borrador' && <Loader2 className="animate-spin" />}Guardar borrador
          </Button>
          <Button onClick={() => guardar(true)} disabled={!!guardando} className="bg-indigo-600 hover:bg-indigo-700 text-white">
            {guardando === 'emitir' && <Loader2 className="animate-spin" />}Emitir
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}