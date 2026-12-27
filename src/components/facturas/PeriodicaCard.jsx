import React from 'react';
import { Card } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Pause, Pencil, Play, Trash2 } from 'lucide-react';
import { euros } from '@/lib/erp-config';
import { FRECUENCIAS } from '@/lib/facturas';

const fecha = (f) => f.split('-').reverse().join('/');

export default function PeriodicaCard({ periodica: p, ocupada, onEditar, onActivar, onBorrar }) {
  const terminada = !p.activa && p.fecha_fin && p.proxima_fecha > p.fecha_fin;
  return (
    <Card className="p-4 border-0 shadow-sm">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="font-medium text-slate-800 md:text-lg truncate">{p.cliente_nombre}</p>
          <p className="text-sm text-slate-500 line-clamp-2">{p.lineas?.[0]?.concepto}{p.lineas?.length > 1 && ` y ${p.lineas.length - 1} más`}</p>
          <p className="text-sm text-slate-700 mt-1">
            {p.activa ? `Próxima: ${fecha(p.proxima_fecha)} · ${p.modo === 'emitir' ? 'se emite sola' : 'queda en borrador'}` : terminada ? `Terminó el ${fecha(p.fecha_fin)}` : 'No genera facturas mientras esté en pausa'}
          </p>
        </div>
        <div className="text-right shrink-0">
          <p className="text-lg md:text-xl font-bold text-slate-800">{euros(p.total)}</p>
          <p className="text-sm text-slate-500">al {FRECUENCIAS[p.frecuencia].toLowerCase()}</p>
          {!p.activa && <Badge className="bg-slate-200 text-slate-700 border-0 mt-1">{terminada ? 'Terminada' : 'En pausa'}</Badge>}
        </div>
      </div>
      {p.ultimo_error && <p className="text-sm text-red-700 bg-red-50 rounded-lg px-3 py-2 mt-3">{p.ultimo_error}</p>}
      <div className="flex items-center gap-2 mt-3">
        <Button size="sm" variant="outline" disabled={ocupada} onClick={onEditar}><Pencil />Editar</Button>
        {!terminada && (
          <Button size="sm" variant="outline" disabled={ocupada} onClick={onActivar}>
            {p.activa ? <><Pause />Pausar</> : <><Play />Reanudar</>}
          </Button>
        )}
        <Button size="sm" variant="ghost" aria-label="Eliminar" title="Eliminar" disabled={ocupada} className="ml-auto text-slate-500 hover:text-red-600" onClick={onBorrar}><Trash2 /></Button>
      </div>
    </Card>
  );
}