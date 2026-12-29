import React, { useState } from 'react';
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Plus, Trash2, Package, Tag } from 'lucide-react';
import ArticuloPicker from '@/components/erp/ArticuloPicker';
import TarifasPicker from '@/components/erp/TarifasPicker';
import { calcTotales, euros, IVA_DEFECTO } from '@/lib/erp-config';
import { calcFactura } from '@/lib/facturas';
import { IVA_GENERAL, claveImpuesto, etiquetaImpuesto, leerClave, opcionesImpuesto } from '@/lib/impuestos';

/**
 * Editor de líneas de un documento ERP (concepto, unidad, cantidad, precio, descuento).
 * Con `regimen` (facturas de venta) cada línea lleva su propio impuesto, a elegir entre `impuestos`, y admite negativos.
 */
export default function LineasEditor({ lineas = [], onChange, iva = IVA_DEFECTO, impuesto = 'IVA', regimen, impuestos = IVA_GENERAL, articulos = [], familias = [], clienteTarifas = [] }) {
  const [picker, setPicker] = useState(false);
  const [tarifasPicker, setTarifasPicker] = useState(false);

  const set = (i, campo, valor) => {
    onChange(lineas.map((l, idx) => (idx === i ? { ...l, [campo]: valor } : l)));
  };
  const totalLinea = (l) =>
    (Number(l.cantidad) || 0) * (Number(l.precio_unitario) || 0) * (1 - (Number(l.descuento) || 0) / 100);

  const añadirDelCatalogo = (a) => {
    onChange([...lineas, {
      codigo: a.codigo || '',
      concepto: a.nombre || a.descripcion || '',
      unidad: a.unidad || 'ud',
      cantidad: 1,
      precio_unitario: Number(a.pvp) || 0,
      descuento: Number(a.descuento_compra) || 0,
    }]);
    setPicker(false);
  };

  const añadirTarifa = (t) => {
    onChange([...lineas, {
      codigo: '',
      concepto: t.nombre || '',
      unidad: t.unidad || 'ud',
      cantidad: 1,
      precio_unitario: Number(t.precio) || 0,
      descuento: 0,
    }]);
    setTarifasPicker(false);
  };

  const t = calcTotales(lineas, iva);
  const factura = regimen ? calcFactura(lineas, regimen) : null;
  const ivaPorLinea = regimen === 'general';

  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between gap-2">
        <p className="text-sm md:text-base font-semibold text-slate-700">Líneas</p>
        <div className="flex gap-2">
          <Button type="button" size="sm" variant="outline" className="h-8 gap-1" onClick={() => setPicker(true)}>
            <Package className="h-3.5 w-3.5" />Del catálogo
          </Button>
          {clienteTarifas.length > 0 && (
            <Button type="button" size="sm" variant="outline" className="h-8 gap-1 text-emerald-600 border-emerald-300 hover:bg-emerald-50" onClick={() => setTarifasPicker(true)}>
              <Tag className="h-3.5 w-3.5" />Tarifas del cliente
            </Button>
          )}
          <Button type="button" size="sm" variant="outline" className="h-8 gap-1" onClick={() => onChange([...lineas, { codigo: '', concepto: '', unidad: 'ud', cantidad: 1, precio_unitario: 0, descuento: 0 }])}>
            <Plus className="h-3.5 w-3.5" />Añadir
          </Button>
        </div>
      </div>

      {lineas.length === 0 && (
        <p className="text-xs text-slate-400 py-2">Sin líneas todavía. Pulsa «Añadir» o «Del catálogo» para empezar.</p>
      )}

      {lineas.map((l, i) => (
        <div key={i} className="rounded-lg border border-slate-200 bg-slate-50/60 p-2.5 space-y-2">
          <div className="flex gap-2">
            <Input value={l.concepto || ''} onChange={e => set(i, 'concepto', e.target.value)} placeholder="Concepto" className="h-9 text-sm" />
            <Button type="button" size="sm" variant="ghost" className="h-9 w-9 p-0 text-slate-400 hover:text-red-500" onClick={() => onChange(lineas.filter((_, idx) => idx !== i))}>
              <Trash2 className="h-4 w-4" />
            </Button>
          </div>
          <div className={`grid grid-cols-3 gap-2 ${ivaPorLinea ? 'sm:grid-cols-6' : 'sm:grid-cols-5'}`}>
            <div>
              <p className="text-[11px] text-slate-500 mb-0.5">Cant.</p>
              <Input type="number" min={regimen ? undefined : '0'} step="0.01" value={l.cantidad ?? ''} onChange={e => set(i, 'cantidad', e.target.value)} className="h-8 text-sm" />
            </div>
            <div>
              <p className="text-[11px] text-slate-500 mb-0.5">Ud</p>
              <Input value={l.unidad || ''} onChange={e => set(i, 'unidad', e.target.value)} placeholder="ud" className="h-8 text-sm" />
            </div>
            <div>
              <p className="text-[11px] text-slate-500 mb-0.5">Precio</p>
              <Input type="number" min="0" step="0.01" value={l.precio_unitario ?? ''} onChange={e => set(i, 'precio_unitario', e.target.value)} className="h-8 text-sm" />
            </div>
            <div>
              <p className="text-[11px] text-slate-500 mb-0.5">Dto %</p>
              <Input type="number" min="0" step="0.01" value={l.descuento ?? ''} onChange={e => set(i, 'descuento', e.target.value)} className="h-8 text-sm" />
            </div>
            {ivaPorLinea && (
              <div>
                <p className="text-[11px] text-slate-500 mb-0.5">Impuesto</p>
                <select
                  aria-label="Impuesto de la línea"
                  value={claveImpuesto(l.impuesto, l.iva ?? 21)}
                  onChange={e => onChange(lineas.map((x, idx) => (idx === i ? { ...x, ...leerClave(e.target.value) } : x)))}
                  className="h-8 w-full rounded-md border border-input bg-background px-2 text-sm"
                >
                  {opcionesImpuesto(impuestos, l.impuesto, l.iva ?? 21).map(([k, label]) => <option key={k} value={k}>{label}</option>)}
                </select>
              </div>
            )}
            <div>
              <p className="text-[11px] text-slate-500 mb-0.5">Total</p>
              <p className="h-8 flex items-center text-sm font-medium text-slate-700">{euros(totalLinea(l))}</p>
            </div>
          </div>
        </div>
      ))}

      <div className="flex flex-wrap justify-end gap-x-6 gap-y-1 pt-1 text-sm md:text-base">
        <span className="text-slate-500">Base: <strong className="text-slate-800">{euros(factura ? factura.base : t.subtotal)}</strong></span>
        {factura
          ? ivaPorLinea && factura.desglose.map(d => <span key={`${d.impuesto}${d.tipo}`} className="text-slate-500">{etiquetaImpuesto(d.impuesto, d.tipo)}: <strong className="text-slate-800">{euros(d.cuota)}</strong></span>)
          : <span className="text-slate-500">{impuesto}: <strong className="text-slate-800">{euros(t.iva_importe)}</strong></span>}
        <span className="text-slate-500">Total: <strong className="text-indigo-700">{euros(factura ? factura.total : t.total)}</strong></span>
      </div>

      <ArticuloPicker open={picker} onClose={() => setPicker(false)} articulos={articulos} familias={familias} onPick={añadirDelCatalogo} />
      <TarifasPicker open={tarifasPicker} onClose={() => setTarifasPicker(false)} tarifas={clienteTarifas} onPick={añadirTarifa} />
    </div>
  );
}