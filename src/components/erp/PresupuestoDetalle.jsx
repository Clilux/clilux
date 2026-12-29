import React, { useState } from 'react';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Download, Send, FileCode2, FileSpreadsheet, Pencil, ArrowRightLeft } from 'lucide-react';
import { Link } from 'react-router-dom';
import { toast } from 'sonner';
import { descargarPresupuestoPDF } from '@/lib/presupuesto-pdf';
import { descargarBC3, presupuestoToBC3 } from '@/lib/bc3';
import { descargarPresupuestoExcel } from '@/lib/presupuesto-excel';
import EnviarPresupuestoModal from '@/components/erp/EnviarPresupuestoModal';
import { aplanarArbol, arbolDe, cantidadPartida, esCapitulo, importeNodo, margenArbol, margenPartida, medicionTotal } from '@/lib/presto-arbol';
import { euros } from '@/lib/erp-config';
import { DESTINOS_PRESUPUESTO } from '@/lib/documentos-erp';
import PasarAMenu from '@/components/erp/PasarAMenu';

const rutaDestino = ({ tipo, id, numero }) => ({
  obra: `/ObraDetail?id=${id}`,
  pedido: `/ErpPedidos?q=${encodeURIComponent(numero || '')}`,
  albaran: '/ErpAlbaranes',
  factura: '/ErpFacturas',
}[tipo] || '/Erp');

const fecha = (f) => {
  if (!f) return '—';
  try { return new Date(f).toLocaleDateString('es-ES'); } catch { return f; }
};

const dimensiones = (m) =>
  [m.unidades, m.longitud, m.ancho, m.alto].map(v => (v === '' || v === undefined ? 1 : v)).join(' × ');

/** Visualización de un presupuesto con acciones de descarga, envío y exportación a Presto. */
export default function PresupuestoDetalle({ open, onClose, presupuesto, client, empresa, sessionTechEmail, onEdit, onSent, onPasarA }) {
  const [enviarOpen, setEnviarOpen] = useState(false);
  const p = presupuesto || {};
  const arbol = arbolDe(p);
  const filas = aplanarArbol(arbol);
  const subtotal = Number(p.subtotal) || 0;
  const ivaPct = Number(p.iva) || 0;
  const margen = margenArbol(arbol);

  const descargarPDF = async () => {
    try {
      await descargarPresupuestoPDF({ presupuesto: p, client, empresa });
    } catch {
      toast.error('No se pudo generar el PDF');
    }
  };

  const exportarBC3 = () => {
    descargarBC3(
      `${(p.numero || 'presupuesto').replace(/\s+/g, '_')}.bc3`,
      presupuestoToBC3({ presupuesto: p, empresa }),
    );
    toast.success('Fichero BC3 generado — compatible con Presto');
  };

  const exportarExcel = () => {
    descargarPresupuestoExcel({ presupuesto: p, client, empresa });
    toast.success('Excel generado con la jerarquía de capítulos y partidas');
  };

  return (
    <>
    <Dialog open={open} onOpenChange={onClose}>
      <DialogContent className="w-full max-w-[95vw] md:max-w-5xl max-h-[92vh] overflow-y-auto overflow-x-hidden">
        <DialogHeader>
          <DialogTitle className="text-xl">Presupuesto {p.numero || ''}</DialogTitle>
        </DialogHeader>

        <div className="space-y-4">
          <div className="rounded-xl bg-indigo-50 border border-indigo-100 p-4 grid md:grid-cols-3 gap-3">
            <div>
              <p className="text-xs text-slate-500">Cliente</p>
              <p className="font-medium text-slate-800">{client?.name || p.cliente_nombre || '—'}</p>
            </div>
            <div>
              <p className="text-xs text-slate-500">Fecha</p>
              <p className="font-medium text-slate-800">{fecha(p.fecha)}</p>
            </div>
            <div>
              <p className="text-xs text-slate-500">Título</p>
              <p className="font-medium text-slate-800">{p.titulo || '—'}</p>
            </div>
            <div>
              <p className="text-xs text-slate-500">Técnico</p>
              <p className="font-medium text-slate-800">{p.created_by_name || '—'}</p>
            </div>
            {p.fecha_validez && (
              <div>
                <p className="text-xs text-slate-500">Válido hasta</p>
                <p className="font-medium text-slate-800">{fecha(p.fecha_validez)}</p>
              </div>
            )}
            {p.enviado_a && (
              <div className="md:col-span-2">
                <p className="text-xs text-slate-500">Último envío</p>
                <p className="font-medium text-slate-800">{p.enviado_a} · {fecha(p.fecha_envio)}</p>
              </div>
            )}
            {p.destinos?.length > 0 && (
              <div className="md:col-span-3">
                <p className="text-xs text-slate-500">Pasado a</p>
                <div className="flex flex-wrap gap-x-4 gap-y-1">
                  {p.destinos.map((d, i) => (
                    <Link key={i} to={rutaDestino(d)} className="font-medium text-indigo-700 hover:underline">
                      {DESTINOS_PRESUPUESTO[d.tipo]} {d.numero}
                    </Link>
                  ))}
                </div>
              </div>
            )}
          </div>

          <div className="rounded-xl border border-slate-200 overflow-hidden">
            <div className="hidden md:grid grid-cols-12 gap-2 bg-slate-50 px-3 py-2 text-xs font-semibold text-slate-500">
              <span className="col-span-5">Concepto</span>
              <span className="col-span-1 text-right">Ud</span>
              <span className="col-span-1 text-right">Cant.</span>
              <span className="col-span-1 text-right">Coste</span>
              <span className="col-span-1 text-right">Precio</span>
              <span className="col-span-1 text-right">Margen</span>
              <span className="col-span-2 text-right">Importe</span>
            </div>

            {filas.length === 0 ? (
              <p className="text-slate-500 p-4 text-sm">Este presupuesto no tiene conceptos.</p>
            ) : filas.map(({ nodo, profundidad }) => (
              <div key={nodo.id} className="border-t border-slate-100">
                <div className={`grid grid-cols-2 md:grid-cols-12 gap-2 px-3 py-2 text-sm md:text-base ${esCapitulo(nodo) ? 'bg-slate-50 font-semibold text-slate-800' : ''}`}>
                  <span className="col-span-2 md:col-span-5 min-w-0 truncate" style={{ paddingLeft: `${profundidad * 14}px` }}>
                    <span className="font-mono text-xs text-slate-400 mr-2">{nodo.codigo}</span>
                    {nodo.resumen || 'Sin resumen'}
                  </span>
                  <span className="md:col-span-1 md:text-right text-slate-500">{nodo.tipo === 'partida' ? nodo.unidad || 'ud' : ''}</span>
                  <span className="md:col-span-1 md:text-right text-slate-600">{nodo.tipo === 'partida' ? cantidadPartida(nodo) : ''}</span>
                  <span className="md:col-span-1 md:text-right text-slate-500">{nodo.tipo === 'partida' ? euros(margenPartida(nodo).coste) : ''}</span>
                  <span className="md:col-span-1 md:text-right text-slate-600">{nodo.tipo === 'partida' ? euros(nodo.precio) : ''}</span>
                  <span className="md:col-span-1 md:text-right font-medium text-emerald-700">
                    {nodo.tipo === 'partida' && !margenPartida(nodo).sinCoste ? `${margenPartida(nodo).pct} %` : ''}
                  </span>
                  <span className={`md:col-span-2 md:text-right font-medium ${esCapitulo(nodo) ? 'text-indigo-700' : 'text-slate-800'}`}>{euros(importeNodo(nodo))}</span>
                </div>
                {nodo.tipo === 'partida' && (nodo.mediciones || []).map((m, i) => (
                  <div key={i} className="grid grid-cols-12 gap-2 px-3 pb-1 text-[11px] text-slate-400">
                    <span className="col-span-8 md:col-span-6" style={{ paddingLeft: `${(profundidad + 1) * 14}px` }}>
                      {m.etiqueta || 'Medición'}
                    </span>
                    <span className="col-span-4 md:col-span-4 md:text-right">{dimensiones(m)}</span>
                    <span className="hidden md:block md:col-span-2 md:text-right">{medicionTotal(m)}</span>
                  </div>
                ))}
              </div>
            ))}
          </div>

          <div className="flex justify-end">
            <div className="w-full md:w-72 space-y-1 text-sm md:text-base">
              <div className="flex justify-between text-slate-500"><span>Base imponible</span><span>{euros(subtotal)}</span></div>
              <div className="flex justify-between text-slate-500"><span>Coste estimado</span><span>{margen.sinCoste ? '—' : euros(margen.coste)}</span></div>
              <div className="flex justify-between text-emerald-700 font-medium">
                <span>Margen</span>
                <span>{margen.sinCoste ? '—' : `${margen.pct} % · ${euros(margen.importe)}`}</span>
              </div>
              <div className="flex justify-between text-slate-500"><span>{p.impuesto || 'IVA'} {ivaPct} %</span><span>{euros(subtotal * ivaPct / 100)}</span></div>
              <div className="flex justify-between text-lg font-bold text-indigo-700 border-t border-slate-200 pt-1">
                <span>Total</span><span>{euros(p.total)}</span>
              </div>
            </div>
          </div>

          {p.observaciones && (
            <div className="rounded-xl bg-slate-50 p-4">
              <p className="text-xs text-slate-500 mb-1">Observaciones</p>
              <p className="text-sm text-slate-700 whitespace-pre-wrap">{p.observaciones}</p>
            </div>
          )}

          <div className="flex flex-wrap justify-end gap-2 pt-1">
            <Button variant="outline" className="gap-2" onClick={exportarBC3}>
              <FileCode2 className="h-4 w-4" />Exportar BC3 (Presto)
            </Button>
            <Button variant="outline" className="gap-2" onClick={exportarExcel}>
              <FileSpreadsheet className="h-4 w-4" />Exportar Excel
            </Button>
            <Button variant="outline" className="gap-2" onClick={descargarPDF}>
              <Download className="h-4 w-4" />Descargar PDF
            </Button>
            <PasarAMenu presupuesto={p} onElegir={(tipo) => onPasarA(p, tipo)}>
              <Button variant="outline" className="gap-2">
                <ArrowRightLeft className="h-4 w-4" />Pasar a…
              </Button>
            </PasarAMenu>
            <Button variant="outline" className="gap-2" onClick={() => { onClose(); onEdit?.(p); }}>
              <Pencil className="h-4 w-4" />Editar
            </Button>
            <Button onClick={() => setEnviarOpen(true)} className="bg-indigo-600 hover:bg-indigo-700 text-white gap-2">
              <Send className="h-4 w-4" />
              Enviar al cliente
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>

    <EnviarPresupuestoModal
      open={enviarOpen}
      onClose={() => setEnviarOpen(false)}
      presupuesto={p}
      client={client}
      empresa={empresa}
      sessionTechEmail={sessionTechEmail}
      onSent={onSent}
    />
    </>
  );
}