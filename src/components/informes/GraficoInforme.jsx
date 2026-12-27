import React from 'react';
import { Bar, CartesianGrid, ComposedChart, Legend, Line, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { Card } from '@/components/ui/card';
import { euros } from '@/lib/erp-config';

const compacto = (n) => Number(n).toLocaleString('es-ES', { notation: 'compact', maximumFractionDigits: 1 });

/** Entradas y salidas en barras, con el resultado en línea. Cada serie es [campo, nombre]. */
export default function GraficoInforme({ titulo, datos, entra, sale, linea }) {
  const vacio = datos.every(d => [entra, sale, linea].every(([campo]) => !d[campo]));

  return (
    <Card className="p-4 border-0 shadow-sm">
      <h2 className="font-semibold text-slate-700 mb-3">{titulo}</h2>
      {vacio ? (
        <p className="text-sm text-slate-500 py-12 text-center">Sin movimientos en este periodo</p>
      ) : (
        <div role="img" aria-label={titulo} className="h-64 md:h-80">
          <ResponsiveContainer width="100%" height="100%">
            <ComposedChart data={datos} margin={{ top: 5, right: 5, left: 0, bottom: 0 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
              <XAxis dataKey="label" tick={{ fontSize: 12, fill: '#475569' }} tickLine={false} />
              <YAxis width={56} tickFormatter={compacto} tick={{ fontSize: 12, fill: '#475569' }} tickLine={false} axisLine={false} />
              <Tooltip formatter={v => euros(v)} />
              <Legend />
              <ReferenceLine y={0} stroke="#94a3b8" />
              <Bar dataKey={entra[0]} name={entra[1]} fill="#059669" radius={[4, 4, 0, 0]} maxBarSize={40} />
              <Bar dataKey={sale[0]} name={sale[1]} fill="#f59e0b" radius={[4, 4, 0, 0]} maxBarSize={40} />
              <Line dataKey={linea[0]} name={linea[1]} stroke="#4f46e5" strokeWidth={2.5} dot={{ r: 3 }} />
            </ComposedChart>
          </ResponsiveContainer>
        </div>
      )}
    </Card>
  );
}