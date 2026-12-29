import React from 'react';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { claveImpuesto, impuestosDe, leerClave, opcionesImpuesto } from '@/lib/impuestos';

const SIN_IMPUESTO = claveImpuesto('IVA', 0);

/** Impuesto de todo el documento. `onChange` recibe { impuesto, iva }. */
export default function SelectorImpuesto({ id, empresa, impuesto, iva, onChange }) {
  const opciones = opcionesImpuesto(impuestosDe(empresa), impuesto, iva).filter(([k]) => k !== SIN_IMPUESTO);
  return (
    <Select value={claveImpuesto(impuesto, iva)} onValueChange={v => onChange(leerClave(v))}>
      <SelectTrigger id={id} className="mt-1"><SelectValue /></SelectTrigger>
      <SelectContent>
        {opciones.map(([k, label]) => <SelectItem key={k} value={k}>{label}</SelectItem>)}
        <SelectItem value={SIN_IMPUESTO}>Sin impuesto</SelectItem>
      </SelectContent>
    </Select>
  );
}