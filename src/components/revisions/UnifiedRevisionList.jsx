import React from 'react';
import { Link } from 'react-router-dom';
import { format } from 'date-fns';
import { es } from 'date-fns/locale';
import { CheckCircle2, ChevronRight, Wrench } from 'lucide-react';
import { Card } from '@/components/ui/card';
import NavHeader from '@/components/navigation/NavHeader';
import { createPageUrl } from '@/utils';
import { revisionTypeLabels, unifiedItemUrl } from '@/lib/revision-utils';

/** Visita unificada: lista de equipos, cada uno con su propia revisión. */
export default function UnifiedRevisionList({ revision, client, building }) {
  const items = revision.unified_equipment_info || [];
  const hechas = items.filter((i) => i.completed_revision_id).length;

  return (
    <div className="min-h-screen p-6">
      <div className="max-w-3xl mx-auto">
        <NavHeader title="Revisión Unificada" />

        <Card className="p-6 mb-6">
          {client && <h2 className="text-xl font-semibold text-slate-800">{client.name}</h2>}
          {building && <p className="text-slate-600">{building.name}</p>}
          <p className="text-slate-500 text-sm mt-1">
            Programada: {format(new Date(revision.scheduled_date), "d 'de' MMMM 'de' yyyy", { locale: es })}
          </p>
          <p className="text-slate-500 text-sm">{hechas} de {items.length} equipos revisados</p>
        </Card>

        <Card className="divide-y overflow-hidden">
          {items.map((item) => {
            const hecha = !!item.completed_revision_id;
            return (
              <Link
                key={`${item.equipment_id}-${item.original_revision_type}`}
                to={hecha
                  ? createPageUrl(`RevisionForm?id=${item.completed_revision_id}`)
                  : unifiedItemUrl(revision.id, item)}
                className="flex items-center gap-3 p-4 hover:bg-slate-50 transition-colors"
              >
                {hecha
                  ? <CheckCircle2 className="h-5 w-5 text-green-600 shrink-0" />
                  : <Wrench className="h-5 w-5 text-slate-400 shrink-0" />}
                <span className="flex-1 min-w-0">
                  <span className="block font-medium text-slate-800 truncate">{item.equipment_name}</span>
                  <span className="block text-sm text-slate-500">
                    {revisionTypeLabels[item.original_revision_type] || item.original_revision_type}
                  </span>
                </span>
                <span className={`text-sm font-medium shrink-0 ${hecha ? 'text-green-700' : 'text-blue-700'}`}>
                  {hecha ? 'Hecha' : 'Realizar'}
                </span>
                <ChevronRight className="h-4 w-4 text-slate-300 shrink-0" />
              </Link>
            );
          })}
        </Card>
      </div>
    </div>
  );
}