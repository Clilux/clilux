import React from 'react';
import { Card } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Banknote, Pencil, Trash2, AlertTriangle, CalendarClock } from 'lucide-react';
import { format, parseISO, isValid } from 'date-fns';
import { es } from 'date-fns/locale';
import { ESTADOS_COBRO, diasVencidaFactura, estadoCobroFactura, pagadoDe, saldoFactura } from '@/lib/finanzas';
import { euros } from '@/lib/erp-config';

const fecha = (f) => {
  if (!f) return '—';
  const d = parseISO(String(f).slice(0, 10));
  return isValid(d) ? format(d, 'd MMM yyyy', { locale: es }) : String(f);
};

/** Factura de venta con su estado de cobro y el aviso de vencimiento. */
export default function FacturaCard({ factura, onCobro, onEdit, onDelete }) {
  const estado = estadoCobroFactura(factura);
  const conf = ESTADOS_COBRO[estado] || ESTADOS_COBRO.pendiente;
  const vencida = diasVencidaFactura(factura);
  const total = Number(factura.total) || 0;
  const cobrado = pagadoDe(factura);
  const saldo = saldoFactura(factura);
  const pct = total > 0 ? Math.min(100, Math.round((cobrado / total) * 100)) : 0;

  return (
    <Card className={`p-3.5 border-0 shadow-sm ${vencida > 0 ? 'ring-2 ring-red-300 bg-red-50/40' : ''}`}>
      <div className="flex flex-col md:flex-row md:items-center gap-3">
        <div className="md:w-36 md:shrink-0 min-w-0">
          <p className="font-mono text-sm md:text-base font-semibold text-slate-800 truncate">{factura.numero || '—'}</p>
          <p className="text-xs text-slate-400">{fecha(factura.fecha)}</p>
        </div>

        <div className="flex-1 min-w-0">
          <p className="text-sm md:text-lg font-medium text-slate-800 truncate">{factura.cliente_nombre || 'Sin cliente'}</p>
          <p className={`text-xs flex items-center gap-1 ${vencida > 0 ? 'text-red-600 font-medium' : 'text-slate-500'}`}>
            <CalendarClock className="h-3 w-3" />
            Cobro: {fecha(factura.fecha_cobro)}
            {vencida > 0 && <span>· vencida hace {vencida} día{vencida !== 1 ? 's' : ''}</span>}
          </p>
          {total > 0 && (
            <div className="mt-1.5 h-1.5 rounded-full bg-slate-100 overflow-hidden">
              <div className={`h-full ${pct >= 100 ? 'bg-emerald-500' : vencida > 0 ? 'bg-red-400' : 'bg-blue-500'}`} style={{ width: `${pct}%` }} />
            </div>
          )}
        </div>

        <div className="md:w-36 md:shrink-0">
          <p className="text-sm md:text-lg font-semibold text-slate-800">{euros(total)}</p>
          <p className="text-[11px] text-slate-500">Cobrado {euros(cobrado)} · Falta {euros(saldo)}</p>
        </div>

        <div className="md:w-40 md:shrink-0">
          <Badge className={`${conf.color} border-0 text-xs`}>{conf.label}</Badge>
          {vencida > 0 && (
            <Badge className="ml-1 bg-red-600 text-white border-0 text-xs gap-1"><AlertTriangle className="h-3 w-3" />Vencida</Badge>
          )}
        </div>

        <div className="flex items-center gap-1 md:shrink-0">
          <Button size="sm" variant="ghost" className="h-8 w-8 p-0 text-slate-400 hover:text-emerald-700 hover:bg-emerald-50" title="Registrar cobro" onClick={() => onCobro(factura)}>
            <Banknote className="h-4 w-4" />
          </Button>
          <Button size="sm" variant="ghost" className="h-8 w-8 p-0 text-slate-400 hover:text-indigo-700 hover:bg-indigo-50" title="Editar" onClick={() => onEdit(factura)}>
            <Pencil className="h-4 w-4" />
          </Button>
          <Button size="sm" variant="ghost" className="h-8 w-8 p-0 text-slate-300 hover:text-red-500 hover:bg-red-50" title="Eliminar" onClick={() => onDelete(factura)}>
            <Trash2 className="h-4 w-4" />
          </Button>
        </div>
      </div>
    </Card>
  );
}