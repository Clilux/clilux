import React from 'react';
import { Label } from '@/components/ui/label';

/** Campo de formulario con etiqueta y texto de ayuda. */
export default function Campo({ id, label, ayuda, className = '', children }) {
  return (
    <div className={className}>
      <Label htmlFor={id}>{label}</Label>
      <div className="mt-1">{children}</div>
      {ayuda && <p className="text-xs text-slate-500 mt-1">{ayuda}</p>}
    </div>
  );
}