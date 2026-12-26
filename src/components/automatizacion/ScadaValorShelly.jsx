import React from 'react';
import { Link } from 'react-router-dom';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';

/** Enlaza un elemento del panel SCADA con un valor de un dispositivo Shelly. */
export default function ScadaValorShelly({ elemento, valores, onChange }) {
  const actual = elemento.ref_tipo === 'shelly' ? elemento.ref_id : '';
  const opciones = Object.entries(valores);

  const elegir = (v) => onChange({
    ...elemento,
    ref_tipo: v === 'ninguno' ? '' : 'shelly',
    ref_id: v === 'ninguno' ? '' : v,
  });

  return (
    <div>
      <Label className="text-slate-600 mb-1">Valor en directo (Shelly)</Label>
      {opciones.length === 0 && !actual ? (
        <p className="text-sm text-slate-500">
          No hay lecturas disponibles. Añade o revisa tus dispositivos en <Link to="/AutomatizacionShelly" className="text-emerald-700 underline">Shelly</Link>.
        </p>
      ) : (
        <Select value={actual || 'ninguno'} onValueChange={elegir}>
          <SelectTrigger><SelectValue /></SelectTrigger>
          <SelectContent>
            <SelectItem value="ninguno">Sin valor</SelectItem>
            {actual && !valores[actual] && <SelectItem value={actual}>Valor no disponible ahora</SelectItem>}
            {opciones.map(([ref, v]) => (
              <SelectItem key={ref} value={ref}>{`${v.cuenta} · ${v.dispositivo} · ${v.label}: ${v.texto}`}</SelectItem>
            ))}
          </SelectContent>
        </Select>
      )}
    </div>
  );
}