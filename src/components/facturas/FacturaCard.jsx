import React from 'react';
import { Card } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { Banknote, CalendarClock, Eye, FileCheck2, FileCode2, FileDown, FileMinus2, Loader2, MoreVertical, Pencil, Send, Trash2 } from 'lucide-react';
import { ESTADOS_COBRO, aDevolver, diasVencidaFactura, estadoCobroFactura, pagadoDe, saldoFactura } from '@/lib/finanzas';
import { euros } from '@/lib/erp-config';

const fecha = (f) => (f ? String(f).slice(0, 10).split('-').reverse().join('/') : '—');

/** Factura de venta. Los borradores se editan; las emitidas solo se cobran, envían o rectifican. */
export default function FacturaCard({ factura: f, ocupada, onVer, onEmitir, onEdit, onDelete, onPDF, onFacturae, onCobro, onEnviar, onRectificar, onSituacion }) {
  const estado = estadoCobroFactura(f);
  const conf = ESTADOS_COBRO[estado];
  const borrador = estado === 'borrador';
  const rectificativa = f.tipo === 'rectificativa';
  const vencida = diasVencidaFactura(f);
  const saldo = saldoFactura(f);
  const devolver = aDevolver(f);
  const cobrable = !borrador && !rectificativa;

  const detalle = rectificativa
    ? `Rectifica la ${f.rectifica_numero}`
    : borrador
    ? (f.origen_numero ? `Desde ${f.origen_numero}` : 'Sin emitir')
    : `Vence el ${fecha(f.fecha_cobro)}`;

  return (
    <Card onClick={() => onVer(f)} className={`p-4 border-0 shadow-sm cursor-pointer hover:shadow-md transition-shadow ${vencida ? 'ring-1 ring-red-300' : ''}`}>
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-sm text-slate-500">
            <span className="font-semibold text-slate-800">{f.numero || 'Borrador'}</span> · {fecha(f.fecha)}
          </p>
          <p className="font-medium text-slate-800 md:text-lg truncate">{f.cliente_nombre || 'Sin cliente'}</p>
          <p className={`text-sm flex items-center gap-1.5 ${vencida ? 'text-red-700 font-medium' : 'text-slate-500'}`}>
            {cobrable && <CalendarClock className="h-3.5 w-3.5 shrink-0" />}
            {vencida ? `Vencida hace ${vencida} día${vencida !== 1 ? 's' : ''}` : detalle}
          </p>
        </div>
        <div className="text-right shrink-0">
          <p className="text-lg md:text-xl font-bold text-slate-800">{euros(f.total)}</p>
          <Badge className={`${conf.color} border-0`}>{conf.label}</Badge>
          {cobrable && saldo > 0 && pagadoDe(f) > 0 && <p className="text-sm text-slate-500 mt-1">Faltan {euros(saldo)}</p>}
          {cobrable && devolver > 0 && <p className="text-sm text-red-700 mt-1">A devolver {euros(devolver)}</p>}
        </div>
      </div>

      <div className="flex items-center gap-2 mt-3 flex-wrap" onClick={e => e.stopPropagation()}>
        <Button size="sm" variant="outline" onClick={() => onVer(f)}><Eye />Ver</Button>
        {borrador && (
          <Button size="sm" disabled={ocupada} onClick={() => onEmitir(f)} className="bg-indigo-600 hover:bg-indigo-700 text-white">
            {ocupada ? <Loader2 className="animate-spin" /> : <FileCheck2 />}Emitir
          </Button>
        )}
        {borrador && <Button size="sm" variant="outline" disabled={ocupada} onClick={() => onEdit(f)}><Pencil />Editar</Button>}
        {cobrable && <Button size="sm" variant="outline" disabled={ocupada} onClick={() => onCobro(f)}><Banknote />Cobros</Button>}
        <Button size="sm" variant="outline" disabled={ocupada} onClick={() => onPDF(f)}>
          {ocupada && !borrador ? <Loader2 className="animate-spin" /> : <FileDown />}PDF
        </Button>
        {!borrador && <Button size="sm" variant="outline" disabled={ocupada} onClick={() => onFacturae(f)}><FileCode2 />Factura digital</Button>}
        {borrador ? (
          <Button size="sm" variant="ghost" aria-label="Eliminar borrador" title="Eliminar borrador" disabled={ocupada} className="ml-auto text-slate-500 hover:text-red-600" onClick={() => onDelete(f)}>
            <Trash2 />
          </Button>
        ) : (
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button size="sm" variant="ghost" aria-label="Más opciones" className="ml-auto text-slate-500"><MoreVertical /></Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              <DropdownMenuItem onSelect={() => onEnviar(f)}><Send className="h-4 w-4 mr-2" />Enviar por email</DropdownMenuItem>
              {cobrable && (
                <>
                  <DropdownMenuItem onSelect={() => onRectificar(f)}><FileMinus2 className="h-4 w-4 mr-2" />Abonar o rectificar</DropdownMenuItem>
                  {saldo > 0 && <DropdownMenuSeparator />}
                  {saldo > 0 && f.estado_cobro !== 'aplazado' && <DropdownMenuItem onSelect={() => onSituacion(f, 'aplazado')}>Marcar como pago aplazado</DropdownMenuItem>}
                  {saldo > 0 && f.estado_cobro !== 'impagada' && <DropdownMenuItem onSelect={() => onSituacion(f, 'impagada')}>Marcar como impagada</DropdownMenuItem>}
                  {saldo > 0 && ['aplazado', 'impagada'].includes(f.estado_cobro) && <DropdownMenuItem onSelect={() => onSituacion(f, 'pendiente')}>Volver a pendiente</DropdownMenuItem>}
                </>
              )}
            </DropdownMenuContent>
          </DropdownMenu>
        )}
      </div>
      {f.enviada_en && <p className="text-xs text-slate-500 mt-2">Enviada a {f.enviada_a} el {fecha(f.enviada_en)}</p>}
    </Card>
  );
}