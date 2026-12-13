import React, { useState, useEffect } from 'react';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Loader2, FileText, Trash2, Mail } from 'lucide-react';
import { base44 } from '@/api/base44Client';
import { toast } from 'sonner';
import { format } from 'date-fns';
import { ESTADOS, tipoInfo } from '@/lib/tareas';

export default function TareaDetalle({ tarea, onClose, onChanged }) {
  const [clientes, setClientes] = useState([]);
  const [clientId, setClientId] = useState(tarea.client_id || '');
  const [estado, setEstado] = useState(tarea.estado || 'nueva');
  const [guardando, setGuardando] = useState(false);
  const [generando, setGenerando] = useState(false);
  const tipo = tipoInfo(tarea.tipo);

  useEffect(() => {
    base44.entities.Client.filter({}, { limit: 300 })
      .then(r => setClientes(r.items || []))
      .catch(() => setClientes([]));
  }, []);

  const actualizar = async (cambios) => {
    setGuardando(true);
    try {
      await base44.entities.TareaPendiente.update(tarea.id, cambios);
      onChanged();
    } catch (e) {
      toast.error(e?.message || 'No se pudo guardar');
    } finally {
      setGuardando(false);
    }
  };

  const generarPresupuesto = async () => {
    if (!clientId) { toast.error('Selecciona el cliente primero'); return; }
    setGenerando(true);
    try {
      const res = await base44.functions.invoke('importarTareaEmail', {
        accion: 'presupuesto',
        tarea_id: tarea.id,
        client_id: clientId,
      });
      const p = res?.data?.presupuesto;
      toast.success(`Presupuesto ${p?.numero || ''} creado en estudio`);
      onChanged();
      onClose();
    } catch (e) {
      toast.error(e?.response?.data?.error || e?.message || 'No se pudo crear el presupuesto');
    } finally {
      setGenerando(false);
    }
  };

  const eliminar = async () => {
    setGuardando(true);
    try {
      await base44.entities.TareaPendiente.delete(tarea.id);
      toast.success('Tarea eliminada');
      onChanged();
      onClose();
    } catch (e) {
      toast.error(e?.message || 'No se pudo eliminar');
    } finally {
      setGuardando(false);
    }
  };

  return (
    <Dialog open onOpenChange={onClose}>
      <DialogContent className="max-w-lg max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="pr-6 leading-snug">{tarea.titulo}</DialogTitle>
        </DialogHeader>

        <div className="space-y-4">
          <div className="flex items-center gap-2 flex-wrap">
            <span className={`text-[11px] font-medium px-2 py-0.5 rounded ${tipo.color}`}>{tipo.label}</span>
            {tarea.fecha_entrada && (
              <span className="text-xs text-slate-400">{format(new Date(tarea.fecha_entrada), 'dd/MM/yyyy')}</span>
            )}
            {tarea.email_de && (
              <span className="inline-flex items-center gap-1 text-xs text-slate-400 truncate">
                <Mail className="h-3 w-3" /> {tarea.email_de}
              </span>
            )}
          </div>

          {tarea.resumen && (
            <div className="rounded-xl bg-slate-50 border border-slate-200 p-3">
              <p className="text-sm text-slate-700 whitespace-pre-line">{tarea.resumen}</p>
            </div>
          )}

          <div>
            <Label className="text-xs">Cliente</Label>
            <Select value={clientId || 'none'} onValueChange={v => setClientId(v === 'none' ? '' : v)}>
              <SelectTrigger className="mt-1">
                <SelectValue placeholder={tarea.cliente_nombre || 'Seleccionar cliente'} />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="none">Sin asignar</SelectItem>
                {clientes.map(c => <SelectItem key={c.id} value={c.id}>{c.name}</SelectItem>)}
              </SelectContent>
            </Select>
            {!tarea.client_id && tarea.cliente_nombre && (
              <p className="text-xs text-amber-600 mt-1">«{tarea.cliente_nombre}» no está en tus clientes: asígnalo para poder presupuestar.</p>
            )}
          </div>

          <div>
            <Label className="text-xs">Estado</Label>
            <Select
              value={estado}
              onValueChange={v => { setEstado(v); actualizar({ estado: v }); }}
            >
              <SelectTrigger className="mt-1"><SelectValue /></SelectTrigger>
              <SelectContent>
                {ESTADOS.map(e => <SelectItem key={e.value} value={e.value}>{e.label}</SelectItem>)}
              </SelectContent>
            </Select>
          </div>

          {tarea.presupuesto_numero && (
            <div className="rounded-xl border border-blue-200 bg-blue-50 p-3 flex items-center gap-2">
              <FileText className="h-4 w-4 text-blue-600" />
              <div>
                <p className="text-sm font-semibold text-blue-800">{tarea.presupuesto_numero}</p>
                <p className="text-xs text-blue-600">Presupuesto en estudio, pendiente de completar importes.</p>
              </div>
            </div>
          )}

          {tarea.texto_original && (
            <div>
              <Label className="text-xs">Copia de la solicitud</Label>
              <div className="mt-1 max-h-48 overflow-y-auto rounded-lg border border-slate-200 bg-white p-3">
                <p className="text-xs text-slate-600 whitespace-pre-line">{tarea.texto_original}</p>
              </div>
            </div>
          )}

          <div className="flex items-center justify-between gap-2 pt-1">
            <Button variant="ghost" size="sm" onClick={eliminar} disabled={guardando} className="text-slate-400 hover:text-red-600">
              <Trash2 className="h-4 w-4 mr-1" /> Eliminar
            </Button>
            {!tarea.presupuesto_id && (
              <Button onClick={generarPresupuesto} disabled={generando} className="bg-brand-600 hover:bg-brand-700 text-white">
                {generando ? <Loader2 className="h-4 w-4 mr-2 animate-spin" /> : <FileText className="h-4 w-4 mr-2" />}
                Generar presupuesto
              </Button>
            )}
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}