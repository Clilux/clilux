import React from 'react';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { PARTES, anioActual } from '@/lib/periodo';

/**
 * Filtro por año y, dentro del año, por trimestre o mes.
 * registros: documentos de los que salen los años disponibles.
 * obligatorio: siempre hay un año elegido (libros de impuestos).
 */
export default function FiltroPeriodo({ value, onChange, registros = [], obligatorio = false }) {
  const actual = Number(anioActual());
  const anios = obligatorio
    ? [0, 1, 2, 3, 4].map(i => String(actual - i))
    : [...new Set([String(actual), ...registros.map(r => String(r.fecha || '').slice(0, 4)).filter(a => /^\d{4}$/.test(a))])].sort().reverse();

  return (
    <div className="flex gap-2">
      <Select
        value={value.meses ? '' : value.anio}
        onValueChange={anio => anio && onChange({ anio, parte: anio === 'todos' || value.meses ? 'anio' : value.parte })}
      >
        <SelectTrigger aria-label="Año" className={`${obligatorio ? 'w-24' : 'w-40'} md:h-11 bg-white`}><SelectValue placeholder="Año" /></SelectTrigger>
        <SelectContent>
          {!obligatorio && <SelectItem value="todos">Todos los años</SelectItem>}
          {anios.map(a => <SelectItem key={a} value={a}>{a}</SelectItem>)}
        </SelectContent>
      </Select>
      <Select
        value={value.meses ? '' : value.parte}
        onValueChange={parte => parte && onChange({ anio: value.anio === 'todos' || value.meses ? String(actual) : value.anio, parte })}
      >
        <SelectTrigger aria-label="Trimestre o mes" className="w-40 md:h-11 bg-white"><SelectValue placeholder="Trimestre o mes" /></SelectTrigger>
        <SelectContent searchable={false}>
          {Object.entries(PARTES).map(([k, v]) => <SelectItem key={k} value={k}>{v}</SelectItem>)}
        </SelectContent>
      </Select>
    </div>
  );
}