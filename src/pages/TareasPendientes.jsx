import React, { useState, useEffect } from 'react';
import { base44 } from '@/api/base44Client';
import { Button } from '@/components/ui/button';
import { Loader2, Plus, Mail, ListTodo } from 'lucide-react';
import { toast } from 'sonner';
import { COLUMNAS } from '@/lib/tareas';
import TareaCard from '@/components/tareas/TareaCard';
import TareaDetalle from '@/components/tareas/TareaDetalle';
import ImportarEmailModal from '@/components/tareas/ImportarEmailModal';

export default function TareasPendientes() {
  const [tareas, setTareas] = useState([]);
  const [loading, setLoading] = useState(true);
  const [sel, setSel] = useState(null);
  const [showImport, setShowImport] = useState(false);

  const cargar = async () => {
    setLoading(true);
    try {
      const res = await base44.entities.TareaPendiente.filter({}, { sort: '-created_date', limit: 300 });
      setTareas(res.items || []);
    } catch (e) {
      toast.error(e?.message || 'No se pudieron cargar las tareas');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { cargar(); }, []);

  return (
    <div className="min-h-screen bg-slate-50">
      <div className="max-w-7xl mx-auto px-4 py-6 space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div>
            <h1 className="text-2xl font-bold text-slate-900 flex items-center gap-2">
              <ListTodo className="h-6 w-6 text-brand-600" /> Tareas pendientes
            </h1>
            <p className="text-sm text-slate-500 mt-0.5">
              Presupuestos e incidencias que llegan por correo, en una sola pizarra.
            </p>
          </div>
          <Button onClick={() => setShowImport(true)} className="bg-brand-600 hover:bg-brand-700 text-white">
            <Mail className="h-4 w-4 mr-2" /> Añadir desde correo
          </Button>
        </div>

        {loading ? (
          <div className="flex justify-center py-16">
            <Loader2 className="h-6 w-6 animate-spin text-slate-400" />
          </div>
        ) : (
          <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-5">
            {COLUMNAS.map(col => {
              const items = tareas.filter(t => (t.estado || 'nueva') === col.id);
              return (
                <div key={col.id} className={`rounded-2xl bg-white border-t-4 ${col.color} border-x border-b border-slate-200 p-3`}>
                  <div className="flex items-center justify-between mb-2">
                    <span className="text-sm font-semibold text-slate-700">{col.label}</span>
                    <span className="text-xs bg-slate-100 rounded-full px-2 py-0.5 text-slate-500">{items.length}</span>
                  </div>
                  <div className="space-y-2">
                    {items.map(t => <TareaCard key={t.id} tarea={t} onOpen={() => setSel(t)} />)}
                    {!items.length && (
                      <p className="text-xs text-slate-400 py-6 text-center">Sin tareas</p>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {sel && (
        <TareaDetalle
          tarea={sel}
          onClose={() => setSel(null)}
          onChanged={cargar}
        />
      )}

      {showImport && (
        <ImportarEmailModal
          onClose={() => setShowImport(false)}
          onCreated={cargar}
        />
      )}
    </div>
  );
}