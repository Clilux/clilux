import React from 'react';
import FiltroPeriodo from '@/components/erp/FiltroPeriodo';

/** Título del informe y filtro de periodo. */
export default function CabeceraInforme({ icon: Icon, titulo, descripcion, periodo, onPeriodo, registros }) {
  return (
    <div className="flex items-center justify-between gap-3 mb-5 flex-wrap">
      <div className="flex items-center gap-3">
        <div className="w-10 h-10 md:w-14 md:h-14 rounded-xl bg-teal-100 flex items-center justify-center shrink-0">
          <Icon className="h-5 w-5 md:h-7 md:w-7 text-teal-700" />
        </div>
        <div>
          <h1 className="text-xl md:text-3xl font-bold text-slate-800">{titulo}</h1>
          <p className="text-sm md:text-base text-slate-500">{descripcion}</p>
        </div>
      </div>
      <FiltroPeriodo value={periodo} onChange={onPeriodo} registros={registros} />
    </div>
  );
}