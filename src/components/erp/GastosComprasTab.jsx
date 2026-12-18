import React, { useMemo, useState } from 'react';
import { Card } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Fuel, Home, Shield, Package, TrendingUp, Wrench, MoreHorizontal, CircleDollarSign } from 'lucide-react';
import { GASTOS, gastoPorTipo, pagadoDe, saldoCompra } from '@/lib/finanzas';
import { euros } from '@/lib/erp-config';

const ICONOS = {
  productos: Package,
  gasolina: Fuel,
  alquileres: Home,
  seguros: Shield,
  inversiones: TrendingUp,
  servicios: Wrench,
  otros: MoreHorizontal,
};

/** Clasificación del gasto de las compras: cuánto se va en cada naturaleza. */
export default function GastosComprasTab({ compras = [], onClasificar }) {
  const [filtro, setFiltro] = useState('all');

  const resumen = useMemo(() => gastoPorTipo(compras), [compras]);
  const total = resumen.reduce((s, r) => s + r.total, 0);
  const sinClasificar = compras.filter(c => !c.gasto_tipo).length;

  const lista = compras
    .filter(c => filtro === 'all' ? true : filtro === 'sin' ? !c.gasto_tipo : c.gasto_tipo === filtro)
    .sort((a, b) => (b.fecha || '').localeCompare(a.fecha || ''));

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
        {resumen.map(r => {
          const Icon = ICONOS[r.tipo] || MoreHorizontal;
          return (
            <Card
              key={r.tipo}
              onClick={() => setFiltro(filtro === r.tipo ? 'all' : r.tipo)}
              className={`p-3 border-0 shadow-sm cursor-pointer hover:shadow-md transition-shadow ${filtro === r.tipo ? 'ring-2 ring-indigo-400' : ''}`}
            >
              <div className={`w-8 h-8 rounded-lg ${r.color} flex items-center justify-center mb-1.5`}>
                <Icon className="h-4 w-4" />
              </div>
              <p className="text-base md:text-xl font-bold text-slate-800">{euros(r.total)}</p>
              <p className="text-[11px] md:text-sm text-slate-500">{r.label} · {r.count}</p>
            </Card>
          );
        })}
        <Card
          onClick={() => setFiltro(filtro === 'sin' ? 'all' : 'sin')}
          className={`p-3 border-0 shadow-sm cursor-pointer hover:shadow-md transition-shadow ${filtro === 'sin' ? 'ring-2 ring-indigo-400' : ''}`}
        >
          <div className="w-8 h-8 rounded-lg bg-slate-100 flex items-center justify-center mb-1.5">
            <CircleDollarSign className="h-4 w-4 text-slate-500" />
          </div>
          <p className="text-base md:text-xl font-bold text-slate-800">{sinClasificar}</p>
          <p className="text-[11px] md:text-sm text-slate-500">Sin clasificar</p>
        </Card>
      </div>

      <Card className="p-3 border-0 shadow-sm">
        <div className="flex items-center justify-between mb-2">
          <p className="text-sm font-semibold text-slate-700">Gasto total del periodo</p>
          <p className="text-sm md:text-lg font-bold text-slate-800">{euros(total)}</p>
        </div>
        <div className="h-2.5 rounded-full bg-slate-100 overflow-hidden flex">
          {resumen.map(r => (
            <div
              key={r.tipo}
              className="h-full bg-teal-500 first:rounded-l-full last:rounded-r-full"
              style={{ width: `${total > 0 ? (r.total / total) * 100 : 0}%`, opacity: 0.45 + (0.55 * (r.total / (total || 1))) }}
              title={`${r.label}: ${euros(r.total)}`}
            />
          ))}
        </div>
      </Card>

      <div className="space-y-2">
        {lista.length === 0 ? (
          <Card className="p-8 text-center border-0 shadow-sm text-sm text-slate-400">Sin compras que mostrar</Card>
        ) : lista.map(c => (
          <Card key={c.id} className="p-3 border-0 shadow-sm">
            <div className="flex flex-col md:flex-row md:items-center gap-2 md:gap-3">
              <div className="md:w-32 md:shrink-0">
                <p className="font-mono text-sm font-semibold text-slate-800 truncate">{c.numero}</p>
                <p className="text-xs text-slate-400">{c.fecha || '—'}</p>
              </div>
              <div className="flex-1 min-w-0">
                <p className="text-sm md:text-base font-medium text-slate-800 truncate">{c.proveedor_nombre || 'Sin proveedor'}</p>
                <p className="text-xs text-slate-500">
                  {c.num_factura ? `Factura ${c.num_factura} · ` : ''}Pagado {euros(pagadoDe(c))} · Falta {euros(saldoCompra(c))}
                </p>
              </div>
              <p className="md:w-28 md:shrink-0 font-semibold text-slate-800">{euros(c.total)}</p>
              <div className="md:w-48 md:shrink-0">
                <Select value={c.gasto_tipo || ''} onValueChange={v => onClasificar?.(c, v)}>
                  <SelectTrigger className={`h-8 text-xs rounded-full border-0 shadow-none ${GASTOS[c.gasto_tipo]?.color || 'bg-slate-100 text-slate-500'}`}>
                    <SelectValue placeholder="Clasificar gasto" />
                  </SelectTrigger>
                  <SelectContent>
                    {Object.entries(GASTOS).map(([k, v]) => <SelectItem key={k} value={k}>{v.label}</SelectItem>)}
                  </SelectContent>
                </Select>
              </div>
              {c.gasto_tipo && (
                <Badge className={`${GASTOS[c.gasto_tipo].color} border-0 text-xs hidden md:inline-flex`}>{GASTOS[c.gasto_tipo].label}</Badge>
              )}
            </div>
          </Card>
        ))}
      </div>
    </div>
  );
}