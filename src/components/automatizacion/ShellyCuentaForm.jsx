import React, { useState } from 'react';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Loader2, Plus, Trash2 } from 'lucide-react';

const VACIO = { id: '', nombre: '', ubicacion: '' };

/** Alta y edición de una cuenta de Shelly Cloud con sus dispositivos. */
export default function ShellyCuentaForm({ cuenta, onClose, onSave }) {
  const [form, setForm] = useState({
    nombre: cuenta?.nombre || '',
    servidor: cuenta?.servidor || '',
    auth_key: '',
    dispositivos: cuenta?.dispositivos?.length ? cuenta.dispositivos : [VACIO],
  });
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const set = (campo) => (e) => setForm(p => ({ ...p, [campo]: e.target.value }));
  const setDispositivo = (i, campo, valor) => setForm(p => ({
    ...p, dispositivos: p.dispositivos.map((d, idx) => (idx === i ? { ...d, [campo]: valor } : d)),
  }));

  const guardar = async (e) => {
    e.preventDefault();
    setSaving(true);
    setError('');
    try {
      await onSave(form, cuenta?.id);
      onClose();
    } catch (err) {
      setError(err.message);
      setSaving(false);
    }
  };

  return (
    <Dialog open onOpenChange={onClose}>
      <DialogContent className="w-full max-w-[95vw] md:max-w-2xl max-h-[92vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{cuenta ? 'Editar instalación Shelly' : 'Nueva instalación Shelly'}</DialogTitle>
        </DialogHeader>

        <form onSubmit={guardar} className="space-y-4">
          <div>
            <Label htmlFor="shelly-nombre">Nombre de la instalación</Label>
            <Input id="shelly-nombre" required value={form.nombre} onChange={set('nombre')} placeholder="Ej: Oficinas Centro" className="mt-1" />
          </div>

          <div className="grid sm:grid-cols-2 gap-3">
            <div>
              <Label htmlFor="shelly-servidor">Servidor</Label>
              <Input id="shelly-servidor" required value={form.servidor} onChange={set('servidor')} placeholder="shelly-103-eu.shelly.cloud" autoCapitalize="none" className="mt-1" />
            </div>
            <div>
              <Label htmlFor="shelly-clave">Clave de autorización</Label>
              <Input
                id="shelly-clave" type="password" autoComplete="new-password" required={!cuenta}
                value={form.auth_key} onChange={set('auth_key')}
                placeholder={cuenta ? 'Guardada. Escribe para cambiarla' : ''} className="mt-1"
              />
            </div>
            <p className="sm:col-span-2 text-sm text-slate-500">
              Las dos están en la app Shelly Cloud, en User settings → Authorization cloud key. Si cambias la contraseña de Shelly, la clave también cambia.
            </p>
          </div>

          <div>
            <p className="text-sm font-medium text-slate-800">Dispositivos</p>
            <p className="text-sm text-slate-500 mb-2">
              El Device Id está en la app Shelly, dentro del dispositivo: Settings → Device Information.
            </p>
            <div className="space-y-2">
              {form.dispositivos.map((d, i) => (
                <div key={i} className="flex gap-2 items-start">
                  <div className="grid sm:grid-cols-3 gap-2 flex-1">
                    <Input aria-label="Device Id" value={d.id} onChange={e => setDispositivo(i, 'id', e.target.value)} placeholder="Device Id" autoCapitalize="none" />
                    <Input aria-label="Nombre del dispositivo" value={d.nombre} onChange={e => setDispositivo(i, 'nombre', e.target.value)} placeholder="Nombre" />
                    <Input aria-label="Ubicación" value={d.ubicacion} onChange={e => setDispositivo(i, 'ubicacion', e.target.value)} placeholder="Ubicación" />
                  </div>
                  <Button
                    type="button" size="icon" variant="ghost" aria-label="Quitar dispositivo" className="text-slate-500 hover:text-red-600"
                    onClick={() => setForm(p => ({ ...p, dispositivos: p.dispositivos.filter((_, idx) => idx !== i) }))}
                  >
                    <Trash2 />
                  </Button>
                </div>
              ))}
            </div>
            <Button
              type="button" variant="outline" size="sm" className="mt-2"
              onClick={() => setForm(p => ({ ...p, dispositivos: [...p.dispositivos, VACIO] }))}
            >
              <Plus />Añadir dispositivo
            </Button>
          </div>

          {error && <p role="alert" className="text-sm text-red-600">{error}</p>}

          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={onClose}>Cancelar</Button>
            <Button type="submit" disabled={saving} className="bg-emerald-600 hover:bg-emerald-700 text-white">
              {saving && <Loader2 className="animate-spin" />}Guardar
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}