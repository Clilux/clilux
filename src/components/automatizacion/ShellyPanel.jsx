import React, { useState } from 'react';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Loader2, Plug, Plus, RefreshCw } from 'lucide-react';
import { toast } from 'sonner';
import ShellyCuentaCard from '@/components/automatizacion/ShellyCuentaCard';
import ShellyCuentaForm from '@/components/automatizacion/ShellyCuentaForm';
import { useShelly } from '@/hooks/useShelly';

/** Instalaciones Shelly y sus valores en directo. */
export default function ShellyPanel() {
  const { cuentas, lecturas, isLoading, isFetching, error, actualizar, saveCuenta, deleteCuenta } = useShelly();
  const [editando, setEditando] = useState(null); // {} = nueva

  const borrar = async (c) => {
    if (!window.confirm(`¿Eliminar la instalación "${c.nombre}"? Los paneles SCADA que la usen dejarán de mostrar sus valores.`)) return;
    try {
      await deleteCuenta(c.id);
      toast.success('Instalación eliminada');
    } catch (e) {
      toast.error(e.message);
    }
  };

  return (
    <>
      <div className="flex items-center justify-between gap-3 mb-5 flex-wrap">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 md:w-14 md:h-14 rounded-xl bg-sky-100 flex items-center justify-center">
            <Plug className="h-5 w-5 md:h-7 md:w-7 text-sky-700" />
          </div>
          <div>
            <h1 className="text-xl md:text-3xl font-bold text-slate-800">Shelly</h1>
            <p className="text-xs md:text-base text-slate-500">Consumos, temperaturas y estados de tus dispositivos</p>
          </div>
        </div>
        <div className="flex gap-2">
          {cuentas.length > 0 && (
            <Button variant="outline" onClick={() => actualizar()} disabled={isFetching}>
              <RefreshCw className={isFetching ? 'animate-spin' : ''} />Actualizar
            </Button>
          )}
          <Button className="bg-emerald-600 hover:bg-emerald-700 text-white" onClick={() => setEditando({})}>
            <Plus />Nueva instalación
          </Button>
        </div>
      </div>

      {error && <p role="alert" className="text-sm text-red-700 bg-red-50 rounded-lg px-3 py-2 mb-4">{error.message}</p>}

      {isLoading ? (
        <div className="flex justify-center py-16"><Loader2 className="h-6 w-6 animate-spin text-slate-400" /></div>
      ) : cuentas.length === 0 ? (
        !error && (
          <Card className="p-10 text-center border-0 shadow-sm">
            <Plug className="h-10 w-10 text-slate-300 mx-auto mb-3" />
            <p className="font-semibold text-slate-700">Todavía no hay instalaciones Shelly</p>
            <p className="text-sm text-slate-500 mt-1">Necesitas el servidor y la clave de tu cuenta Shelly Cloud, y el Device Id de cada dispositivo.</p>
          </Card>
        )
      ) : (
        <div className="grid grid-cols-1 xl:grid-cols-2 gap-4 items-start">
          {cuentas.map(c => (
            <ShellyCuentaCard
              key={c.id}
              cuenta={c}
              lectura={lecturas.find(l => l.cuenta_id === c.id)}
              cargando={isFetching}
              onEditar={() => setEditando(c)}
              onBorrar={() => borrar(c)}
            />
          ))}
        </div>
      )}

      {editando && (
        <ShellyCuentaForm cuenta={editando.id ? editando : null} onClose={() => setEditando(null)} onSave={saveCuenta} />
      )}
    </>
  );
}