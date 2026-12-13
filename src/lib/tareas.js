import { FileText, AlertTriangle, ClipboardList } from 'lucide-react';

export const COLUMNAS = [
  { id: 'nueva', label: 'Nuevas', color: 'border-slate-300' },
  { id: 'en_estudio', label: 'En estudio', color: 'border-amber-300' },
  { id: 'presupuestada', label: 'Presupuestadas', color: 'border-blue-300' },
  { id: 'en_ejecucion', label: 'En ejecución', color: 'border-violet-300' },
  { id: 'hecha', label: 'Hechas', color: 'border-emerald-300' },
];

export const TIPOS = {
  presupuesto: { label: 'Presupuesto', color: 'bg-blue-100 text-blue-700', icon: FileText },
  incidencia: { label: 'Incidencia', color: 'bg-red-100 text-red-700', icon: AlertTriangle },
  tarea: { label: 'Tarea', color: 'bg-slate-100 text-slate-600', icon: ClipboardList },
};

export const PRIORIDADES = {
  baja: { label: 'Baja', color: 'bg-slate-100 text-slate-500' },
  media: { label: 'Media', color: 'bg-amber-100 text-amber-700' },
  alta: { label: 'Alta', color: 'bg-red-100 text-red-700' },
};

export const ESTADOS = COLUMNAS.map(c => ({ value: c.id, label: c.label }));

export function tipoInfo(tipo) {
  return TIPOS[tipo] || TIPOS.tarea;
}