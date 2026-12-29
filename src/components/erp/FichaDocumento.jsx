import React from 'react';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { euros } from '@/lib/erp-config';
import { importeLinea } from '@/lib/documentos-erp';

export const fechaCorta = (f) => (f ? String(f).slice(0, 10).split('-').reverse().join('/') : '—');

/**
 * Interior de un documento: datos, líneas, totales, pagos y textos.
 * datos / textos: [etiqueta, valor]; los vacíos no se muestran.
 * totales: [etiqueta, importe]; el último es el total.
 */
export default function FichaDocumento({ titulo, datos, lineas, totales = [], pagos, pagosTitulo = 'Pagos', textos = [], sinImportes, onClose, children }) {
  return (
    <Dialog open onOpenChange={onClose}>
      <DialogContent className="w-full max-w-[95vw] md:max-w-4xl max-h-[92vh] overflow-y-auto overflow-x-hidden">
        <DialogHeader><DialogTitle className="text-xl">{titulo}</DialogTitle></DialogHeader>
        <div className="space-y-4">
          <div className="rounded-xl bg-indigo-50 border border-indigo-100 p-4 grid grid-cols-2 md:grid-cols-3 gap-3">
            {datos.filter(([, v]) => v).map(([label, valor]) => (
              <div key={label} className="min-w-0">
                <p className="text-xs text-slate-500">{label}</p>
                <p className="font-medium text-slate-800 break-words">{valor}</p>
              </div>
            ))}
          </div>

          {lineas && (
            <div className="rounded-xl border border-slate-200 overflow-hidden">
              <p className="bg-slate-50 px-3 py-2 text-xs font-semibold text-slate-600">Conceptos</p>
              {lineas.length === 0 && <p className="text-slate-500 p-3 text-sm">Este documento no tiene líneas.</p>}
              {lineas.map((l, i) => (
                <div key={i} className="flex items-start justify-between gap-4 px-3 py-2.5 border-t border-slate-100">
                  <div className="min-w-0">
                    <p className="text-slate-800 whitespace-pre-wrap break-words">{l.concepto || 'Sin concepto'}</p>
                    <p className="text-sm text-slate-500">
                      {[
                        l.codigo,
                        `${Number(l.cantidad) || 0} ${l.unidad || 'ud'}${sinImportes ? '' : ` × ${euros(l.precio_unitario)}`}`,
                        !sinImportes && Number(l.descuento) > 0 && `Dto. ${l.descuento} %`,
                        !sinImportes && l.iva != null && `${l.impuesto || 'IVA'} ${l.iva} %`,
                      ].filter(Boolean).join(' · ')}
                    </p>
                  </div>
                  {!sinImportes && <p className="font-medium text-slate-800 shrink-0">{euros(importeLinea(l))}</p>}
                </div>
              ))}
            </div>
          )}

          {!sinImportes && totales.length > 0 && (
            <div className="ml-auto w-full md:w-72 space-y-1">
              {totales.map(([label, importe], i) => (
                <div key={label} className={`flex justify-between ${i === totales.length - 1 ? 'text-lg font-bold text-indigo-700 border-t border-slate-200 pt-1' : 'text-slate-600'}`}>
                  <span>{label}</span><span>{euros(importe)}</span>
                </div>
              ))}
            </div>
          )}

          {pagos && (
            <div className="rounded-xl border border-slate-200 overflow-hidden">
              <p className="px-3 py-2 bg-slate-50 text-xs font-semibold text-slate-600">{pagosTitulo}</p>
              {pagos.length === 0 && <p className="px-3 py-3 text-sm text-slate-500">Todavía no hay ninguno registrado.</p>}
              {pagos.map((p, i) => (
                <div key={i} className="flex justify-between gap-3 px-3 py-2 border-t border-slate-100 text-sm">
                  <span className="text-slate-600">{[fechaCorta(p.fecha), p.metodo, p.nota].filter(Boolean).join(' · ')}</span>
                  <span className="font-medium text-slate-800">{euros(p.importe)}</span>
                </div>
              ))}
            </div>
          )}

          {textos.filter(([, v]) => v).map(([label, texto]) => (
            <div key={label} className="rounded-xl bg-slate-50 p-4">
              <p className="text-xs text-slate-500 mb-1">{label}</p>
              <p className="text-sm text-slate-700 whitespace-pre-wrap">{texto}</p>
            </div>
          ))}

          <div className="flex flex-wrap justify-end gap-2">{children}</div>
        </div>
      </DialogContent>
    </Dialog>
  );
}