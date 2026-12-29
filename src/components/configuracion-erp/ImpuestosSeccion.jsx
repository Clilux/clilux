import React from 'react';
import { Percent, Plus, Trash2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import SeccionAjustes from '@/components/configuracion-erp/SeccionAjustes';
import { IVA_GENERAL, etiquetaImpuesto } from '@/lib/impuestos';

/** Impuestos propios de la empresa, además del IVA general. */
export default function ImpuestosSeccion({ impuestos, onChange }) {
  const cambiar = (i, campo, valor) => onChange(impuestos.map((x, k) => (k === i ? { ...x, [campo]: valor } : x)));

  return (
    <SeccionAjustes icon={Percent} titulo="Impuestos" descripcion="Se pueden elegir en facturas, presupuestos, pedidos, compras y gastos.">
      <div className="flex flex-wrap gap-2 mb-4">
        {IVA_GENERAL.map(i => (
          <span key={i.porcentaje} className="rounded-full bg-slate-100 px-3 py-1 text-sm text-slate-700">{etiquetaImpuesto(i.nombre, i.porcentaje)}</span>
        ))}
      </div>

      <datalist id="nombres-impuesto"><option value="IVA" /><option value="IGIC" /><option value="IPSI" /></datalist>
      <div className="space-y-2">
        {impuestos.map((x, i) => (
          <div key={i} className="flex items-center gap-2">
            <Input aria-label="Nombre del impuesto" list="nombres-impuesto" required maxLength={12} value={x.nombre} onChange={e => cambiar(i, 'nombre', e.target.value)} placeholder="IGIC" className="flex-1" />
            <Input aria-label="Porcentaje" type="number" required min="0.01" max="100" step="0.01" value={x.porcentaje} onChange={e => cambiar(i, 'porcentaje', e.target.value)} placeholder="7" className="w-24" />
            <span className="text-slate-500">%</span>
            <Button type="button" variant="ghost" size="icon" aria-label="Quitar impuesto" className="text-slate-400 hover:text-red-600" onClick={() => onChange(impuestos.filter((_, k) => k !== i))}>
              <Trash2 />
            </Button>
          </div>
        ))}
      </div>
      <Button type="button" variant="outline" className="mt-3" onClick={() => onChange([...impuestos, { nombre: '', porcentaje: '' }])}>
        <Plus />Añadir impuesto
      </Button>
      <p className="text-sm text-slate-500 mt-4">Se suman a la base, como el IVA. Las retenciones, que se restan, no van aquí.</p>
    </SeccionAjustes>
  );
}