import React, { useState } from 'react';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Loader2, Sparkles, Mail } from 'lucide-react';
import { base44 } from '@/api/base44Client';
import { toast } from 'sonner';

export default function ImportarEmailModal({ onClose, onCreated }) {
  const [from, setFrom] = useState('');
  const [subject, setSubject] = useState('');
  const [body, setBody] = useState('');
  const [cargando, setCargando] = useState(false);

  const importar = async () => {
    if (!body.trim()) { toast.error('Pega el texto del correo'); return; }
    setCargando(true);
    try {
      const res = await base44.functions.invoke('importarTareaEmail', { accion: 'importar', from, subject, body });
      const data = res?.data || {};
      toast.success(
        data.presupuesto
          ? `Tarea creada y presupuesto ${data.presupuesto.numero} en estudio`
          : 'Tarea creada. Asígnale el cliente para presupuestarla.'
      );
      onCreated();
      onClose();
    } catch (e) {
      toast.error(e?.response?.data?.error || e?.message || 'No se pudo analizar el correo');
    } finally {
      setCargando(false);
    }
  };

  return (
    <Dialog open onOpenChange={onClose}>
      <DialogContent className="max-w-lg max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Mail className="h-5 w-5 text-brand-600" /> Añadir desde un correo
          </DialogTitle>
        </DialogHeader>

        <div className="space-y-3">
          <p className="text-sm text-slate-600">
            Pega el correo del cliente y lo convierto en tarea. Si reconozco al cliente,
            creo también el presupuesto con su copia y lo dejo en estudio.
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
            <Label className="text-xs">Texto del correo *</Label>
            <textarea
              className="w-full mt-1 rounded-md border border-input bg-background px-3 py-2 text-sm min-h-[160px] resize-none focus:outline-none focus:ring-1 focus:ring-ring"
              value={body}
              onChange={e => setBody(e.target.value)}
              placeholder="Pega aquí el mensaje del cliente tal cual lo has recibido"
            />
          </div>

          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={onClose} disabled={cargando}>Cancelar</Button>
            <Button onClick={importar} disabled={cargando} className="bg-brand-600 hover:bg-brand-700 text-white">
              {cargando ? <Loader2 className="h-4 w-4 mr-2 animate-spin" /> : <Sparkles className="h-4 w-4 mr-2" />}
              {cargando ? 'Analizando...' : 'Crear tarea'}
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}