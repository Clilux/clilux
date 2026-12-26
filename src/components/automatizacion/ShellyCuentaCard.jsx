import React from 'react';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Loader2, Pencil, Trash2 } from 'lucide-react';

function Dispositivo({ dispositivo, estado, cargando }) {
  let aviso = '';
  if (!estado) aviso = cargando ? 'Leyendo valores...' : 'Sin lectura: revisa el Device Id';
  else if (!estado.valores.length) aviso = 'Este dispositivo no envía valores que se puedan mostrar';

  return (
    <div className="py-3 border-t border-slate-100">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="font-medium text-slate-800 truncate">{dispositivo.nombre || dispositivo.id}</p>
          <p className="text-sm text-slate-500 truncate">{[dispositivo.ubicacion, dispositivo.id].filter(Boolean).join(' · ')}</p>
        </div>
        {estado && (
          <span className={`text-xs font-medium px-2 py-0.5 rounded-full shrink-0 ${estado.online ? 'bg-emerald-100 text-emerald-700' : 'bg-slate-100 text-slate-600'}`}>
            {estado.online ? 'Conectado' : 'Sin conexión'}
          </span>
        )}
      </div>
      {aviso ? (
        <p className="text-sm text-slate-500 mt-2">{aviso}</p>
      ) : (
        <dl className="grid grid-cols-2 sm:grid-cols-3 gap-x-4 gap-y-2 mt-2">
          {estado.valores.map(v => (
            <div key={v.key}>
              <dt className="text-xs text-slate-500">{v.label}</dt>
              <dd className="font-semibold text-slate-800">{v.texto}</dd>
            </div>
          ))}
        </dl>
      )}
    </div>
  );
}

/** Instalación Shelly con las lecturas de sus dispositivos. */
export default function ShellyCuentaCard({ cuenta, lectura, cargando, onEditar, onBorrar }) {
  const dispositivos = cuenta.dispositivos || [];
  return (
    <Card className="p-4 md:p-5 border-0 shadow-sm">
      <div className="flex items-center justify-between gap-2 mb-3">
        <div className="min-w-0">
          <h2 className="font-semibold text-slate-800 md:text-lg truncate">{cuenta.nombre}</h2>
          <p className="text-sm text-slate-500 truncate">{cuenta.servidor}</p>
        </div>
        <div className="flex items-center shrink-0">
          {cargando && <Loader2 className="h-4 w-4 animate-spin text-slate-400 mr-1" />}
          <Button size="icon" variant="ghost" aria-label="Editar" title="Editar" className="text-slate-500 hover:text-emerald-700" onClick={onEditar}><Pencil /></Button>
          <Button size="icon" variant="ghost" aria-label="Eliminar" title="Eliminar" className="text-slate-500 hover:text-red-600" onClick={onBorrar}><Trash2 /></Button>
        </div>
      </div>
      {lectura?.error && <p role="alert" className="text-sm text-red-700 bg-red-50 rounded-lg px-3 py-2 mb-3">{lectura.error}</p>}
      {dispositivos.length === 0 && <p className="text-sm text-slate-500">Edita la instalación para añadir dispositivos.</p>}
      {dispositivos.map(d => (
        (!lectura?.error || lectura.dispositivos[d.id]) && (
          <Dispositivo key={d.id} dispositivo={d} estado={lectura?.dispositivos?.[d.id]} cargando={cargando} />
        )
      ))}
    </Card>
  );
}