import React from 'react';
import { Mail, FileText, CalendarDays } from 'lucide-react';
import { format } from 'date-fns';
import { tipoInfo, PRIORIDADES } from '@/lib/tareas';

export default function TareaCard({ tarea, onOpen }) {
  const tipo = tipoInfo(tarea.tipo);
  const Icon = tipo.icon;
  const prio = PRIORIDADES[tarea.prioridad] || PRIORIDADES.media;

  return (
    <button
      type="button"
      onClick={onOpen}
      className="w-full text-left rounded-xl border border-slate-200 bg-white p-3 shadow-sm hover:shadow-md hover:border-brand-300 transition-all"
    >
      <div className="flex items-center gap-1.5 flex-wrap mb-1.5">
        <span className={`inline-flex items-center gap-1 text-[11px] font-medium px-1.5 py-0.5 rounded ${tipo.color}`}>
          <Icon className="h-3 w-3" /> {tipo.label}
        </span>
        {tarea.prioridad === 'alta' && (
          <span className={`text-[11px] font-medium px-1.5 py-0.5 rounded ${prio.color}`}>Urgente</span>
        )}
      </div>

      <p className="text-sm font-semibold text-slate-800 leading-snug line-clamp-2">{tarea.titulo}</p>

      {tarea.cliente_nombre && (
        <p className="text-xs text-slate-500 mt-1 truncate">{tarea.cliente_nombre}</p>
      )}

      {tarea.resumen && (
        <p className="text-xs text-slate-500 mt-1 line-clamp-2">{tarea.resumen}</p>
      )}

      {tarea.presupuesto_numero && (
        <p className="mt-2 inline-flex items-center gap-1 text-[11px] font-medium text-blue-700 bg-blue-50 px-1.5 py-0.5 rounded">
          <FileText className="h-3 w-3" /> {tarea.presupuesto_numero}
        </p>
      )}

      <div className="flex items-center gap-2 mt-2 text-[11px] text-slate-400">
        {tarea.origen === 'email' && <Mail className="h-3 w-3" />}
        {tarea.fecha_entrada && (
          <span className="inline-flex items-center gap-1">
            <CalendarDays className="h-3 w-3" /> {format(new Date(tarea.fecha_entrada), 'dd/MM')}
          </span>
        )}
      </div>
    </button>
  );
}