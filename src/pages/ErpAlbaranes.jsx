import React, { useState } from 'react';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import { Plus, FileText, Loader2, ClipboardList } from 'lucide-react';
import { toast } from 'sonner';
import ErpLayout from '@/components/erp/ErpLayout';
import AlbaranTrabajoCard from '@/components/trabajo/AlbaranTrabajoCard';
import AlbaranTrabajoDetalle from '@/components/trabajo/AlbaranTrabajoDetalle';
import AlbaranTrabajoForm from '@/components/trabajo/AlbaranTrabajoForm';
import DeleteConfirmDialog from '@/components/ui/DeleteConfirmDialog';
import ConvertirDocumentoModal from '@/components/erp/ConvertirDocumentoModal';
import { useAlbaranesTrabajo } from '@/hooks/useAlbaranesTrabajo';
import FiltroPeriodo from '@/components/erp/FiltroPeriodo';
import { esParte } from '@/lib/partes';
import { SIN_PERIODO, filtrarPeriodo } from '@/lib/periodo';
import { euros } from '@/lib/erp-config';

export default function ErpAlbaranes() {
  const {
    albaranes, isLoading, clients, obras, techRecord,
    hideRates, isSessionTech, effEmail, effName, saveAlbaran, deleteAlbaran, refresh,
  } = useAlbaranesTrabajo();

  const [view, setView] = useState('list'); // list | form
  const [editing, setEditing] = useState(null);
  const [viendo, setViendo] = useState(null);
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [convirtiendo, setConvirtiendo] = useState(null);
  const [search, setSearch] = useState('');
  const [periodo, setPeriodo] = useState(SIN_PERIODO);

  // Los partes de trabajo son documentos internos: aquí solo se listan albaranes.
  const soloAlbaranes = albaranes.filter(a => !esParte(a));
  const delPeriodo = filtrarPeriodo(soloAlbaranes, periodo);

  const filtered = delPeriodo.filter(a =>
    !search ||
    (a.numero || '').toLowerCase().includes(search.toLowerCase()) ||
    (a.titulo || '').toLowerCase().includes(search.toLowerCase()) ||
    (a.client_name || '').toLowerCase().includes(search.toLowerCase())
  ).sort((a, b) => (b.fecha || '').localeCompare(a.fecha || ''));

  const totalImporte = filtered.reduce((s, a) => s + (Number(a.total) || 0), 0);

  const handleDelete = async () => {
    if (!deleteTarget) return;
    try {
      await deleteAlbaran(deleteTarget.id);
      toast.success('Albarán eliminado');
    } catch {
      toast.error('Error al eliminar');
    } finally {
      setDeleteTarget(null);
    }
  };

  if (view === 'form') {
    return (
      <AlbaranTrabajoForm
        record={editing}
        prefill={null}
        clients={clients}
        obras={obras}
        existingCount={soloAlbaranes.length}
        isSessionTech={isSessionTech}
        effectiveEmail={effEmail}
        techRecord={techRecord}
        tecnicoNombre={effName}
        hideRates={hideRates}
        onBack={() => { setView('list'); setEditing(null); }}
        onSaved={saveAlbaran}
      />
    );
  }

  return (
    <ErpLayout active="albaranes">
      <div className="flex items-center justify-between gap-3 mb-5 flex-wrap">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 md:w-14 md:h-14 rounded-xl bg-cyan-100 flex items-center justify-center">
            <ClipboardList className="h-5 w-5 md:h-7 md:w-7 text-cyan-700" />
          </div>
          <div>
            <h1 className="text-xl md:text-3xl font-bold text-slate-800">Albaranes</h1>
            <p className="text-xs md:text-base text-slate-400">Documento que se entrega y firma el cliente</p>
          </div>
        </div>
        <Button className="bg-indigo-600 hover:bg-indigo-700 text-white" onClick={() => { setEditing(null); setView('form'); }}>
          <Plus className="h-4 w-4 mr-1" />Nuevo albarán
        </Button>
      </div>

      <div className="grid grid-cols-2 lg:grid-cols-3 gap-3 mb-5">
        <Card className="p-4 border-0 shadow-sm">
          <p className="text-2xl md:text-3xl font-bold text-slate-800">{delPeriodo.length}</p>
          <p className="text-xs md:text-base text-slate-500">Albaranes registrados</p>
        </Card>
        <Card className="p-4 border-0 shadow-sm">
          <p className="text-2xl md:text-3xl font-bold text-emerald-700">
            {delPeriodo.filter(a => a.estado === 'firmado').length}
          </p>
          <p className="text-xs md:text-base text-slate-500">Firmados por el cliente</p>
        </Card>
        {!hideRates && (
          <Card className="p-4 border-0 shadow-sm">
            <p className="text-2xl md:text-3xl font-bold text-indigo-700">{euros(totalImporte)}</p>
            <p className="text-xs md:text-base text-slate-500">Importe listado</p>
          </Card>
        )}
      </div>

      <div className="flex gap-3 mb-4 flex-wrap">
        <Input placeholder="Buscar por nº, título o cliente..." value={search} onChange={e => setSearch(e.target.value)} className="bg-white md:h-11 flex-1 min-w-[200px]" />
        <FiltroPeriodo value={periodo} onChange={setPeriodo} registros={soloAlbaranes} />
      </div>

      {isLoading ? (
        <div className="flex justify-center py-12"><Loader2 h-6 w-6 className="h-6 w-6 animate-spin text-slate-400" /></div>
      ) : filtered.length === 0 ? (
        <Card className="p-10 text-center bg-white border-0 shadow-sm">
          <FileText className="h-10 w-10 text-slate-300 mx-auto mb-2" />
          <p className="text-slate-400 text-sm">{soloAlbaranes.length ? 'Ningún albarán coincide con los filtros' : 'No hay albaranes todavía'}</p>
          <Button className="mt-4 bg-indigo-600 hover:bg-indigo-700 text-white" onClick={() => { setEditing(null); setView('form'); }}>
            <Plus className="h-4 w-4 mr-1" />Nuevo albarán
          </Button>
        </Card>
      ) : (
        <div className="space-y-3">
          <Badge variant="secondary" className="text-xs">{filtered.length} albarán{filtered.length !== 1 ? 'es' : ''}</Badge>
          {filtered.map(a => (
            <AlbaranTrabajoCard
              key={a.id}
              albaran={a}
              hideRates={hideRates}
              onVer={setViendo}
              onEdit={(al) => { setEditing(al); setView('form'); }}
              onDelete={(al) => setDeleteTarget(al)}
              onConvertir={(al) => setConvirtiendo(al)}
            />
          ))}
        </div>
      )}

      {viendo && (
        <AlbaranTrabajoDetalle
          albaran={viendo}
          hideRates={hideRates}
          onClose={() => setViendo(null)}
          onEdit={(al) => { setViendo(null); setEditing(al); setView('form'); }}
        />
      )}

      <DeleteConfirmDialog
        open={!!deleteTarget}
        onOpenChange={(open) => !open && setDeleteTarget(null)}
        title="¿Eliminar albarán?"
        description="Se eliminará también del módulo Servicios. Esta acción no se puede deshacer."
        onConfirm={handleDelete}
        isLoading={false}
      />

      <ConvertirDocumentoModal
        open={!!convirtiendo}
        onClose={() => setConvirtiendo(null)}
        origenTipo="albaran"
        origen={convirtiendo}
        onConvertido={refresh}
      />
    </ErpLayout>
  );
}