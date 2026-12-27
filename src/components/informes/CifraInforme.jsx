import React from 'react';
import { Card } from '@/components/ui/card';
import { euros } from '@/lib/erp-config';

/** Cifra destacada. Con signo, se pinta en verde o rojo según el resultado. */
export default function CifraInforme({ label, valor, signo = false }) {
  const color = !signo ? 'text-slate-800' : valor < 0 ? 'text-red-700' : 'text-emerald-700';
  return (
    <Card className="p-4 border-0 shadow-sm">
      <p className="text-sm text-slate-500">{label}</p>
      <p className={`text-xl md:text-2xl font-bold ${color}`}>{euros(valor)}</p>
    </Card>
  );
}