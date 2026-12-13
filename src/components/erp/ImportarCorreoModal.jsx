import React, { useState } from 'react';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Loader2, Sparkles, Mail } from 'lucide-react';
import { base44 } from '@/api/base44Client';
import { toast } from 'sonner';

/** Pega el correo de un cliente y genera el presupuesto directamente en el ERP. */
export default function ImportarCorreoModal({ onClose, clients = [], onCreated }) {
  const [from, setFrom] = useState('');
  const [subject, setSubject] = useState('');
  const [body, setBody] = useState('');
  const [clientId, setClientId] = useState('');
  const [cargando, setCargando] = useState(false);
  const [sinCliente, setSinCliente] = useState(null);

  const invocar = async (payload) => {
    const res = await base44.functions.invoke('importarTareaEmail', payload);
    return res?.data || {};
  };

  const crear = async () => {
    if (!body.trim()) { toast.error('Pega el texto del correo'); return; }
    setCargando(true);
    try {
      const data = await invocar({ accion: 'importar', from, subject, body, client_id: clientId || undefined });
      if (data.presupuesto) {
        toast.success(`Presupuesto ${data.presupuesto.numero} creado desde el correo`);
        onCreated(data.presupuesto);
        onClose();
      } else {
        setSinCliente(data.tarea || {});
        toast.info('No he identificado al cliente. Elígelo para crear el presupuesto.');
      }
    } catch (e) {
      toast.error(e?.response?.data?.error || e?.message || 'No se pudo analizar el correo');
    } finally {
      setCargando(false);
    }
  };

  const asignarCliente = async () => {
    if (!clientId) { toast.error('Elige el cliente'); return; }
    setCargando(true);
    try {
      const data = await invocar({ accion: 'presupuesto', tarea_id: sinCliente.id, client_id: clientId });
      toast.success(`Presupuesto ${data.presupuesto.numero} creado`);
      onCreated(data.presupuesto);
      onClose();
    } catch (e) {
      toast.error(e?.response?.data?.error || e?.message || 'No se pudo crear el presupuesto');
    } finally {
      setCargando(false);
    }
  };

  return (
    <Dialog open onOpenChange={onClose}>
      <DialogContent className="max-w-lg max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Mail className="h-5 w-5 text-indigo-600" /> Presupuesto desde un correo
          </DialogTitle>
        </DialogHeader>

        {sinCliente ? (
          <div className="space-y-4">
            <div className="rounded-lg bg-slate-50 border border-slate-200 p-3">
              <p className="text-sm font-medium text-slate-800">{sinCliente.titulo || 'Solicitud recibida'}</p>
              {sinCliente.resumen && <p className="text-xs text-slate-500 mt-1">{sinCliente.resumen}</p>}
            </div>
            <div>
              <Label className="text-xs">Cliente *</Label>
              <Select value={clientId} onValueChange={setClientId}>
                <SelectTrigger className="mt-1"><SelectValue placeholder="Elige el cliente" /></SelectTrigger>
                <SelectContent>
                  {clients.map(c => <SelectItem key={c.id} value={c.id}>{c.name}</SelectItem>)}
                </SelectContent>
              </Select>
            </div>
            <div className="flex justify-end gap-2">
              <Button variant="outline" onClick={onClose} disabled={cargando}>Cancelar</Button>
              <Button onClick={asignarCliente} disabled={cargando} className="bg-indigo-600 hover:bg-indigo-700 text-white">
                {cargando && <Loader2 className="h-4 w-4 mr-2 animate-spin" />}
                Crear presupuesto
              </Button>
            </div>
          </div>
        ) : (
          <div className="space-y-3">
            <p className="text-sm text-slate-600">
              Pega el correo del cliente y genero el presupuesto con sus conceptos. Puedes indicar el cliente
              o dejar que lo reconozca solo.
            </p>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              <div>
                <Label className="text-xs">De</Label>
                <Input className="mt-1" value={from} onChange={e => setFrom(e.target.value)} placeholder="cliente@empresa.com" />
              </div>
              <div>
                <Label className="text-xs">Asunto</Label>
                <Input className="mt-1" value={subject} onChange={e => setSubject(e.target.value)} placeholder="Presupuesto cambio de máquina" />
              </div>
            </div>

            <div>
              <Label className="text-xs">Cliente (opcional)</Label>
              <Select value={clientId} onValueChange={setClientId}>
                <SelectTrigger className="mt-1"><SelectValue placeholder="Reconocerlo del correo" /></SelectTrigger>
                <SelectContent>
                  {clients.map(c => <SelectItem key={c.id} value={c.id}>{c.name}</SelectItem>)}
                </SelectContent>
              </Select>
            </div>

            <div>
              <Label className="text-xs">Texto del correo *</Label>
              <textarea
                className="w-full mt-1 rounded-md border border-input bg-background px-3 py-2 text-sm min-h-[150px] resize-none focus:outline-none focus:ring-1 focus:ring-ring"
                value={body}
                onChange={e => setBody(e.target.value)}
                placeholder="Pega aquí el mensaje del cliente tal cual lo has recibido"
              />
            </div>

            <div className="flex justify-end gap-2">
              <Button variant="outline" onClick={onClose} disabled={cargando}>Cancelar</Button>
              <Button onClick={crear} disabled={cargando} className="bg-indigo-600 hover:bg-indigo-700 text-white">
                {cargando ? <Loader2 className="h-4 w-4 mr-2 animate-spin" /> : <Sparkles className="h-4 w-4 mr-2" />}
                {cargando ? 'Analizando...' : 'Crear presupuesto'}
              </Button>
            </div>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}