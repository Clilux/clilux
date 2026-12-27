import React from 'react';
import { Card } from '@/components/ui/card';
import { euros } from '@/lib/erp-config';

/** Estado de resultados línea a línea, con su peso sobre los ingresos. */
export default function CuentaResultados({ r, periodo }) {
  const filas = [
    { label: 'Ingresos por ventas', valor: r.ingresos, fuerte: true },
    { label: 'Facturas de proveedor', valor: 0 - r.proveedores },
    { label: 'Margen bruto', valor: r.margen, fuerte: true },
    ...r.tipos.map(t => ({ label: t.label, valor: -t.total })),
    { label: 'Resultado', valor: r.resultado, fuerte: true },
  ];
  const peso = (v) => (r.ingresos > 0 ? `${((v / r.ingresos) * 100).toLocaleString('es-ES', { maximumFractionDigits: 1 })} %` : '—');

  return (
    <Card className="border-0 shadow-sm overflow-x-auto">
      <table className="w-full text-sm md:text-base">
        <thead>
          <tr className="text-left text-slate-600 bg-slate-50">
            <th className="px-4 py-2.5 font-medium">{periodo}</th>
            <th className="px-4 py-2.5 font-medium text-right">Importe</th>
            <th className="px-4 py-2.5 font-medium text-right">% ingresos</th>
          </tr>
        </thead>
        <tbody>
          {filas.map(f => (
            <tr key={f.label} className={`border-t border-slate-100 ${f.fuerte ? 'font-semibold text-slate-800 bg-slate-50' : 'text-slate-600'}`}>
              <td className={`py-2.5 pr-4 ${f.fuerte ? 'pl-4' : 'pl-8'}`}>{f.label}</td>
              <td className={`px-4 py-2.5 text-right whitespace-nowrap ${f.fuerte && f.valor < 0 ? 'text-red-700' : ''}`}>{euros(f.valor)}</td>
              <td className="px-4 py-2.5 text-right whitespace-nowrap">{peso(f.valor)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </Card>
  );
}