import React from 'react';
import { Landmark, Plus, Trash2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import SeccionAjustes from '@/components/configuracion-erp/SeccionAjustes';

/** Cuentas que se pueden elegir al facturar. Siempre hay una predeterminada. */
export default function CuentasSeccion({ cuentas, onChange }) {
  const cambiar = (i, campo, valor) => onChange(cuentas.map((c, k) => (k === i ? { ...c, [campo]: valor } : c)));
  const elegir = (i) => onChange(cuentas.map((c, k) => ({ ...c, predeterminada: k === i })));
  const quitar = (i) => {
    const resto = cuentas.filter((_, k) => k !== i);
    onChange(resto.some(c => c.predeterminada) ? resto : resto.map((c, k) => ({ ...c, predeterminada: k === 0 })));
  };

  return (
    <SeccionAjustes icon={Landmark} titulo="Cuentas para cobrar" descripcion="En cada factura por transferencia eliges una. Si no eliges, sale la predeterminada.">
      {!cuentas.length && <p className="text-sm text-slate-600 mb-3">Todavía no hay cuentas: las facturas salen sin número de cuenta.</p>}
      <div className="space-y-3">
        {cuentas.map((c, i) => (
          <div key={i} className="rounded-lg border border-slate-200 p-3">
            <div className="flex flex-wrap items-center gap-2">
              <Input aria-label="Nombre de la cuenta" required maxLength={40} value={c.nombre} onChange={e => cambiar(i, 'nombre', e.target.value)} placeholder="Nombre del banco" className="w-full sm:w-44" />
              <Input aria-label="IBAN" required value={c.iban} onChange={e => cambiar(i, 'iban', e.target.value.toUpperCase())} placeholder="ES00 0000 0000 0000 0000 0000" className="flex-1 min-w-[180px]" />
              <Button type="button" variant="ghost" size="icon" aria-label="Quitar cuenta" className="text-slate-400 hover:text-red-600" onClick={() => quitar(i)}>
                <Trash2 />
              </Button>
            </div>
            <label className="mt-2 inline-flex items-center gap-2 text-sm text-slate-600 cursor-pointer">
              <input type="radio" name="cuenta-predeterminada" checked={c.predeterminada} onChange={() => elegir(i)} className="h-4 w-4 accent-indigo-600" />
              Predeterminada
            </label>
          </div>
        ))}
      </div>
      <Button type="button" variant="outline" className="mt-3" onClick={() => onChange([...cuentas, { nombre: '', iban: '', predeterminada: !cuentas.length }])}>
        <Plus />Añadir cuenta
      </Button>
    </SeccionAjustes>
  );
}