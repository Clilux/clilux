import React from 'react';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Banknote, Eye, Pencil, Trash2 } from 'lucide-react';
import { GASTOS, diasVencidaCompra, estadoCompra, saldoCompra } from '@/lib/finanzas';
import { ESTADOS, euros } from '@/lib/erp-config';

const fechaCorta = (f) => (f ? String(f).slice(0, 10).split('-').reverse().join('/') : '—');

export default function GastoCard({ gasto, onVer, onEditar, onPagos, onBorrar }) {
  const tipo = GASTOS[gasto.categoria] || GASTOS.otros;
  const estado = estadoCompra(gasto);
  const vencido = diasVencidaCompra(gasto);

  return (
    <Card onClick={onVer} className={`p-3.5 border-0 shadow-sm cursor-pointer hover:shadow-md transition-shadow flex flex-col sm:flex-row sm:items-center gap-3 ${vencido ? 'ring-2 ring-red-200 bg-red-50/40' : ''}`}>
      <div className="flex-1 min-w-0">
        <div className="flex items-center gap-2 flex-wrap">
          <span className={`px-2 py-0.5 rounded-full text-xs font-medium ${tipo.color}`}>{tipo.label}</span>
          <span className={`px-2 py-0.5 rounded-full text-xs font-medium ${ESTADOS.gasto[estado].color}`}>{ESTADOS.gasto[estado].label}</span>
          {vencido > 0 && <span className="text-xs font-medium text-red-600">Vencido hace {vencido} d</span>}
        </div>
        <p className="font-medium text-slate-800 truncate mt-1">{gasto.concepto}</p>
        <p className="text-sm text-slate-500 truncate">
          {[fechaCorta(gasto.fecha), gasto.proveedor_nombre].filter(Boolean).join(' · ')}
        </p>
        {gasto.notas && <p className="text-sm text-slate-500 truncate">{gasto.notas}</p>}
      </div>

      <div className="flex items-center justify-between gap-3 shrink-0">
        <div className="sm:text-right">
          <p className="text-lg font-semibold text-slate-800">{euros(gasto.total)}</p>
          {estado === 'parcial' && <p className="text-xs text-slate-500">Falta {euros(saldoCompra(gasto))}</p>}
        </div>
        <div className="flex" onClick={e => e.stopPropagation()}>
          <Button size="icon" variant="ghost" title="Ver" aria-label="Ver" className="text-slate-500 hover:text-indigo-700" onClick={onVer}>
            <Eye />
          </Button>
          <Button size="icon" variant="ghost" title="Pagos" aria-label="Pagos" className="text-slate-500 hover:text-emerald-700" onClick={onPagos}>
            <Banknote />
          </Button>
          <Button size="icon" variant="ghost" title="Editar" aria-label="Editar" className="text-slate-500 hover:text-indigo-700" onClick={onEditar}>
            <Pencil />
          </Button>
          <Button size="icon" variant="ghost" title="Eliminar" aria-label="Eliminar" className="text-slate-500 hover:text-red-600" onClick={onBorrar}>
            <Trash2 />
          </Button>
        </div>
      </div>
    </Card>
  );
}