import React from 'react';
import { Card } from '@/components/ui/card';
import { euros } from '@/lib/erp-config';
import { PARTES } from '@/lib/periodo';

export const nombreMes = (mes) => `${PARTES[`M${mes.slice(5)}`]} ${mes.slice(0, 4)}`;

/** Cómo evoluciona el dinero del banco mes a mes. */
export default function PrevisionMeses({ filas }) {
  return (
    <Card className="border-0 shadow-sm overflow-x-auto">
      <table className="w-full min-w-[520px] text-sm md:text-base">
        <thead>
          <tr className="text-left text-slate-600 bg-slate-50">
            {['Mes', 'Entra', 'Sale', 'Queda a fin de mes'].map((t, i) => (
              <th key={t} className={`px-4 py-2.5 font-medium ${i ? 'text-right' : ''}`}>{t}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {filas.map(f => (
            <tr key={f.mes} className="border-t border-slate-100">
              <td className="px-4 py-2.5 text-slate-800">{nombreMes(f.mes)}</td>
              <td className="px-4 py-2.5 text-right text-emerald-700">{euros(f.entradas)}</td>
              <td className="px-4 py-2.5 text-right text-slate-700">{euros(f.salidas + f.habituales)}</td>
              <td className={`px-4 py-2.5 text-right font-semibold ${f.saldo < 0 ? 'text-red-700' : 'text-slate-800'}`}>{euros(f.saldo)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </Card>
  );
}