import React, { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { HardHat, Loader2 } from 'lucide-react';
import { toast } from 'sonner';
import { base44 } from '@/api/base44Client';
import { getSessionToken } from '@/lib/passwordHash';
import { hoy } from '@/lib/finanzas';

/** Crea una obra con los datos e importe de un presupuesto. */
export default function PasarAObraModal({ presupuesto: p, client, companyId, tecnico, onClose, onCreada }) {
  const queryClient = useQueryClient();
  const email = sessionStorage.getItem('technician_email');
  const [form, setForm] = useState({
    nombre: p.titulo || `Obra ${p.numero || ''}`.trim(),
    building_id: 'ninguno',
    fecha_inicio: hoy(),
    fecha_fin_prevista: '',
    presupuesto_inicial: p.subtotal ?? 0,
  });
  const [guardando, setGuardando] = useState(false);
  const set = (campo) => (e) => setForm(f => ({ ...f, [campo]: e.target.value }));

  const proxy = async (entity, extra) => {
    const { data } = await base44.functions.invoke('getCompanyData', { technician_email: email, session_token: getSessionToken(), entity, ...extra });
    if (data?.error) throw new Error(data.error);
    return data?.data;
  };

  const { data: edificios = [] } = useQuery({
    queryKey: ['edificios-cliente', p.client_id, email || 'admin'],
    queryFn: async () => (email
      ? ((await proxy('buildings')) || []).filter(b => b.client_id === p.client_id)
      : base44.entities.Building.filter({ client_id: p.client_id })),
  });

  const crear = async () => {
    setGuardando(true);
    const edificio = edificios.find(b => b.id === form.building_id);
    const record = {
      nombre: form.nombre.trim(),
      descripcion: `Generada desde el presupuesto ${p.numero || ''}`.trim(),
      estado: 'activa',
      client_id: p.client_id,
      client_name: client?.name || p.cliente_nombre || '',
      building_id: edificio?.id || '',
      building_name: edificio?.name || '',
      building_address: edificio?.address || client?.address || '',
      fecha_inicio: form.fecha_inicio || null,
      fecha_fin_prevista: form.fecha_fin_prevista || null,
      presupuesto_inicial: Number(form.presupuesto_inicial) || 0,
      responsable_id: tecnico?.id || '',
      responsable_nombre: tecnico?.name || '',
      company_id: p.company_id || client?.company_id || companyId || '',
      notas: p.observaciones || '',
    };
    try {
      const obra = email ? await proxy('obra_create', { record }) : await base44.entities.Obra.create(record);
      queryClient.invalidateQueries({ queryKey: ['obras'] });
      toast.success('Obra creada');
      onCreada(obra);
      onClose();
    } catch (e) {
      toast.error(e.message || 'No se pudo crear la obra');
      setGuardando(false);
    }
  };

  return (
    <Dialog open onOpenChange={onClose}>
      <DialogContent className="w-full max-w-[95vw] md:max-w-lg max-h-[92vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="text-xl">Pasar {p.numero || 'presupuesto'} a obra</DialogTitle>
        </DialogHeader>
        <div className="space-y-4">
          <p className="text-sm text-slate-600">Cliente: <strong className="text-slate-800">{client?.name || p.cliente_nombre || '—'}</strong></p>
          <div>
            <Label htmlFor="obra-nombre">Nombre de la obra *</Label>
            <Input id="obra-nombre" value={form.nombre} onChange={set('nombre')} className="mt-1" />
          </div>
          <div>
            <Label>Edificio</Label>
            <Select value={form.building_id} onValueChange={v => setForm(f => ({ ...f, building_id: v }))}>
              <SelectTrigger className="mt-1"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="ninguno">Sin edificio</SelectItem>
                {edificios.map(b => <SelectItem key={b.id} value={b.id}>{b.name}</SelectItem>)}
              </SelectContent>
            </Select>
          </div>
          <div className="grid sm:grid-cols-2 gap-3">
            <div>
              <Label htmlFor="obra-inicio">Inicio</Label>
              <Input id="obra-inicio" type="date" value={form.fecha_inicio} onChange={set('fecha_inicio')} className="mt-1" />
            </div>
            <div>
              <Label htmlFor="obra-fin">Fin previsto</Label>
              <Input id="obra-fin" type="date" value={form.fecha_fin_prevista} onChange={set('fecha_fin_prevista')} className="mt-1" />
            </div>
          </div>
          <div>
            <Label htmlFor="obra-importe">Importe de la obra (sin IVA)</Label>
            <Input id="obra-importe" type="number" min="0" step="0.01" value={form.presupuesto_inicial} onChange={set('presupuesto_inicial')} className="mt-1" />
          </div>
          <div className="flex justify-end gap-3">
            <Button variant="outline" onClick={onClose}>Cancelar</Button>
            <Button onClick={crear} disabled={guardando || !form.nombre.trim()} className="bg-indigo-600 hover:bg-indigo-700 text-white">
              {guardando ? <Loader2 className="animate-spin" /> : <HardHat />}Crear obra
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}