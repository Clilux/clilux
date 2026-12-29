import React from 'react';
import { Card } from '@/components/ui/card';

/** Bloque de la configuración del ERP. */
export default function SeccionAjustes({ icon: Icon, titulo, descripcion, children }) {
  return (
    <Card className="p-4 md:p-6 border-0 shadow-sm">
      <div className="flex items-start gap-3 mb-5">
        <div className="w-10 h-10 rounded-xl bg-indigo-50 flex items-center justify-center shrink-0">
          <Icon className="h-5 w-5 text-indigo-700" />
        </div>
        <div>
          <h2 className="text-lg font-semibold text-slate-800">{titulo}</h2>
          <p className="text-sm text-slate-500">{descripcion}</p>
        </div>
      </div>
      {children}
    </Card>
  );
}