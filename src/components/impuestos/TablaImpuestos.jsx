import React from 'react';
import { Card } from '@/components/ui/card';

/** Tabla de un libro. Cada columna: { label, valor(fila), num } */
export default function TablaImpuestos({ columnas, filas, vacio }) {
  if (!filas.length) return <Card className="p-10 text-center border-0 shadow-sm text-slate-500">{vacio}</Card>;
  return (
    <Card className="border-0 shadow-sm overflow-x-auto">
      <table className="w-full text-sm">
        <thead className="bg-slate-50 text-slate-600">
          <tr>
            {columnas.map(c => <th key={c.label} scope="col" className={`px-3 py-2.5 font-medium whitespace-nowrap ${c.num ? 'text-right' : 'text-left'}`}>{c.label}</th>)}
          </tr>
        </thead>
        <tbody>
          {filas.map((f, i) => (
            <tr key={i} className="border-t border-slate-100">
              {columnas.map(c => (
                <td key={c.label} className={`px-3 py-2.5 text-slate-700 ${c.num ? 'text-right tabular-nums whitespace-nowrap' : ''}`}>{c.valor(f)}</td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </Card>
  );
}