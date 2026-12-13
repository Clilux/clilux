import React, { useState } from 'react';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { ClipboardList, Plus, Trash2, Save, Loader2, Clock } from 'lucide-react';
import { toast } from 'sonner';
import { format, parseISO } from 'date-fns';
import { es } from 'date-fns/locale';
import { usePartesTrabajo } from '@/hooks/usePartesTrabajo';

const filaVacia = (horas) => ({
  client_id: '',
  obra_id: '',
  horas: Number(horas) > 0 ? String(horas) : '',
  descripcion: '',
  materiales: '',
});

/**
 * Formulario de partes al terminar la jornada.
 * Reparte las horas fichadas entre los clientes/obras en los que se ha estado.
 */
export default function PartesJornadaModal({ registro, horasSugeridas, onClose }) {
  const { clients, obras, saveParte } = usePartesTrabajo({ withPartes: false });

  const fecha = (registro?.fecha || format(new Date(), 'yyyy-MM-dd')).slice(0, 10);
  const totalHoras = Number(horasSugeridas ?? registro?.horas_efectivas ?? registro?.horas_normales ?? 0);

  const [partes, setPartes] = useState(() => [filaVacia(totalHoras)]);
  const [guardando, setGuardando] = useState(false);

  const repartidas = partes.reduce((a, p) => a + (Number(p.horas) || 0), 0);
  const restantes = Math.round((totalHoras - repartidas) * 100) / 100;

  const setCampo = (i, campo, valor) =>
    setPartes(prev => prev.map((p, idx) => (idx === i ? { ...p, [campo]: valor } : p)));

  const addParte = () => setPartes(prev => [...prev, filaVacia(restantes > 0 ? restantes : '')]);
  const delParte = (i) => setPartes(prev => prev.filter((_, idx) => idx !== i));

  const guardar = async () => {
    if (!clients.length) { toast.error('No hay clientes cargados'); return; }
    if (partes.some(p => !p.client_id || !(Number(p.horas) > 0))) {
      toast.error('Completa el cliente y las horas de cada parte');
      return;
    }
    setGuardando(true);
    try {
      for (const p of partes) {
        const obra = obras.find(o => o.id === p.obra_id);
        await saveParte({
          fecha,
          horas: Number(p.horas),
          client_id: p.client_id,
          client_name: clients.find(c => c.id === p.client_id)?.name || '',
          obra_id: p.obra_id || '',
          obra_nombre: obra?.nombre || '',
          descripcion: p.descripcion,
          notas: p.materiales ? `Materiales: ${p.materiales}` : '',
          registro_horario_id: registro?.id || '',
        });
      }
      toast.success(partes.length === 1 ? 'Parte registrado' : `${partes.length} partes registrados`);
      onClose();
    } catch (e) {
      toast.error(e?.message || 'No se pudieron guardar los partes');
    } finally {
      setGuardando(false);
    }
  };

  const fechaLabel = (() => {
    try { return format(parseISO(fecha), "EEEE d 'de' MMMM", { locale: es }); } catch { return fecha; }
  })();

  return (
    <Dialog open onOpenChange={onClose}>
      <DialogContent className="max-w-lg max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <ClipboardList className="h-5 w-5 text-brand-600" />
            Partes del día
          </DialogTitle>
        </DialogHeader>

        <div className="space-y-4 pt-1">
          <div className="rounded-xl bg-brand-50 border border-brand-100 p-3">
            <p className="text-sm font-semibold text-slate-800 capitalize">{fechaLabel}</p>
            <div className="flex items-center gap-4 mt-1 text-xs text-slate-600">
              <span className="flex items-center gap-1">
                <Clock className="h-3.5 w-3.5" /> {totalHoras} h fichadas
              </span>
              <span className={restantes === 0 ? 'text-emerald-600 font-semibold' : restantes < 0 ? 'text-red-500 font-semibold' : 'text-amber-600 font-semibold'}>
                {repartidas} h repartidas
                {restantes > 0 && ` · faltan ${restantes} h`}
                {restantes < 0 && ` · te pasas ${Math.abs(restantes)} h`}
              </span>
            </div>
          </div>

          {!clients.length && (
            <p className="text-sm text-amber-700 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2">
              No tienes clientes cargados todavía.
            </p>
          )}

          {partes.map((p, i) => {
            const obrasCliente = p.client_id
              ? obras.filter(o => !o.client_id || o.client_id === p.client_id)
              : obras;
            return (
              <div key={i} className="rounded-xl border border-slate-200 p-3 space-y-2.5">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-slate-500 uppercase tracking-wide">
                    Parte {i + 1}
                  </span>
                  {partes.length > 1 && (
                    <Button variant="ghost" size="icon" className="h-7 w-7 text-slate-400 hover:text-red-500"
                      onClick={() => delParte(i)}>
                      <Trash2 className="h-3.5 w-3.5" />
                    </Button>
                  )}
                </div>

                <div>
                  <Label className="text-xs">Cliente *</Label>
                  <Select value={p.client_id || ''}
                    onValueChange={v => setPartes(prev => prev.map((x, idx) => idx === i ? { ...x, client_id: v, obra_id: '' } : x))}>
                    <SelectTrigger className="mt-1"><SelectValue placeholder="Seleccionar cliente..." /></SelectTrigger>
                    <SelectContent>
                      {clients.map(c => <SelectItem key={c.id} value={c.id}>{c.name}</SelectItem>)}
                    </SelectContent>
                  </Select>
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <Label className="text-xs">Horas *</Label>
                    <Input type="number" step="0.25" min="0" className="mt-1" value={p.horas}
                      onChange={e => setCampo(i, 'horas', e.target.value)} placeholder="0" />
                  </div>
                  <div>
                    <Label className="text-xs">Obra</Label>
                    <Select value={p.obra_id || 'none'} onValueChange={v => setCampo(i, 'obra_id', v === 'none' ? '' : v)}>
                      <SelectTrigger className="mt-1"><SelectValue placeholder="Sin obra" /></SelectTrigger>
                      <SelectContent>
                        <SelectItem value="none">Sin obra</SelectItem>
                        {obrasCliente.map(o => <SelectItem key={o.id} value={o.id}>{o.nombre}</SelectItem>)}
                      </SelectContent>
                    </Select>
                  </div>
                </div>

                <div>
                  <Label className="text-xs">Trabajos realizados</Label>
                  <textarea
                    className="w-full mt-1 rounded-md border border-input bg-background px-3 py-2 text-sm min-h-[70px] resize-none focus:outline-none focus:ring-1 focus:ring-ring"
                    value={p.descripcion}
                    onChange={e => setCampo(i, 'descripcion', e.target.value)}
                    placeholder="Qué has hecho en este sitio" />
                </div>

                <div>
                  <Label className="text-xs">Materiales usados</Label>
                  <Input className="mt-1" value={p.materiales}
                    onChange={e => setCampo(i, 'materiales', e.target.value)}
                    placeholder="Ej: 2 filtros G4, 1 kg R410A" />
                </div>
              </div>
            );
          })}

          <Button variant="outline" onClick={addParte} className="w-full border-dashed">
            <Plus className="h-4 w-4 mr-2" />Añadir otro sitio
          </Button>

          <div className="flex justify-between gap-2 pt-1">
            <Button variant="ghost" onClick={onClose} disabled={guardando} className="text-slate-500">
              Ahora no
            </Button>
            <Button onClick={guardar} disabled={guardando || !clients.length} className="bg-emerald-600 hover:bg-emerald-700 text-white">
              {guardando ? <Loader2 className="h-4 w-4 mr-2 animate-spin" /> : <Save className="h-4 w-4 mr-2" />}
              {guardando ? 'Guardando...' : (partes.length === 1 ? 'Guardar parte' : 'Guardar partes')}
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}