import React from 'react';
import { Hash } from 'lucide-react';
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import Campo from '@/components/facturas/Campo';
import SeccionAjustes from '@/components/configuracion-erp/SeccionAjustes';
import { DOCUMENTOS_NUMERADOS, formatoNumero } from '@/lib/numeracion';

/** Prefijo de cada documento, separador y numeración de partida de las facturas. */
export default function NumeracionSeccion({ form, poner }) {
  const ponerPrefijo = (tipo, valor) =>
    poner('prefijos', { ...form.prefijos, [tipo]: valor.toUpperCase().replace(/[^A-Z0-9]/g, '') });

  return (
    <SeccionAjustes icon={Hash} titulo="Numeración" descripcion="Los cambios se aplican a los documentos nuevos; los que ya existen conservan su número.">
      <Campo id="c-separador" label="Separador" className="max-w-xs mb-5">
        <Select value={form.separador} onValueChange={v => poner('separador', v)}>
          <SelectTrigger id="c-separador"><SelectValue /></SelectTrigger>
          <SelectContent>
            <SelectItem value="/">Barra: {formatoNumero('factura', 'FAC', '/', 1)}</SelectItem>
            <SelectItem value="-">Guion: {formatoNumero('factura', 'FAC', '-', 1)}</SelectItem>
          </SelectContent>
        </Select>
      </Campo>

      <div className="grid gap-x-6 gap-y-4 sm:grid-cols-2 xl:grid-cols-4">
        {Object.entries(DOCUMENTOS_NUMERADOS).map(([tipo, label]) => (
          <Campo key={tipo} id={`c-${tipo}`} label={label} ayuda={`Ejemplo: ${formatoNumero(tipo, form.prefijos[tipo] || '…', form.separador, 1)}`}>
            <Input id={`c-${tipo}`} required maxLength={10} value={form.prefijos[tipo]} onChange={e => ponerPrefijo(tipo, e.target.value)} />
          </Campo>
        ))}
      </div>

      <div className="mt-5 rounded-lg bg-slate-50 p-4">
        <p className="text-sm text-slate-600 mb-3">
          Si este año ya has facturado con otro programa y el mismo prefijo, indica por qué número ibas. En las facturas conviene cambiar el prefijo al empezar el año.
        </p>
        <div className="grid grid-cols-2 gap-4 max-w-md">
          <Campo id="c-anio" label="Año">
            <Input id="c-anio" type="number" value={form.inicio_ejercicio} onChange={e => poner('inicio_ejercicio', e.target.value)} className="bg-white" />
          </Campo>
          <Campo id="c-ultimo" label="Último número usado">
            <Input id="c-ultimo" type="number" min="0" placeholder="0" value={form.inicio_numero} onChange={e => poner('inicio_numero', e.target.value)} className="bg-white" />
          </Campo>
        </div>
      </div>
    </SeccionAjustes>
  );
}