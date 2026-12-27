import React from 'react';
import { Card } from '@/components/ui/card';
import { euros } from '@/lib/erp-config';

const COLUMNAS = [
  ['cobros', 'Cobros'],
  ['proveedores', 'Proveedores'],
  ['gastos', 'Gastos'],
  ['neto', 'Diferencia'],
  ['acumulado', 'Acumulado'],
];

/** Entradas y salidas de dinero de cada mes o año. */
export default function TablaCaja({ filas }) {
  return (
    <Card className="border-0 shadow-sm overflow-x-auto">
      <table className="w-full min-w-[640px] text-sm md:text-base">
        <thead>
          <tr className="text-left text-slate-600 bg-slate-50">
            <th className="px-4 py-2.5 font-medium">Periodo</th>
            {COLUMNAS.map(([campo, label]) => <th key={campo} className="px-4 py-2.5 font-medium text-right">{label}</th>)}
          </tr>
        </thead>
        <tbody>
          {filas.map(f => (
            <tr key={f.label} className="border-t border-slate-100 text-slate-700">
              <td className="px-4 py-2.5 text-slate-800">{f.label}</td>
              {COLUMNAS.map(([campo]) => (
                <td key={campo} className={`px-4 py-2.5 text-right whitespace-nowrap ${f[campo] < 0 ? 'text-red-700' : ''}`}>{euros(f[campo])}</td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </Card>
  );
}