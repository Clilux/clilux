import React, { useState } from 'react';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import { Plus, Loader2, ClipboardCheck, FileText } from 'lucide-react';
import { toast } from 'sonner';
import ErpLayout from '@/components/erp/ErpLayout';
import AlbaranTrabajoCard from '@/components/trabajo/AlbaranTrabajoCard';
import AlbaranTrabajoDetalle from '@/components/trabajo/AlbaranTrabajoDetalle';
import AlbaranTrabajoForm from '@/components/trabajo/AlbaranTrabajoForm';
import ConvertirParteModal from '@/components/trabajo/ConvertirParteModal';
import ConvertirDocumentoModal from '@/components/erp/ConvertirDocumentoModal';
import DeleteConfirmDialog from '@/components/ui/DeleteConfirmDialog';
import { useAlbaranesTrabajo } from '@/hooks/useAlbaranesTrabajo';
import FiltroPeriodo from '@/components/erp/FiltroPeriodo';
import { esParte } from '@/lib/partes';
import { SIN_PERIODO, filtrarPeriodo } from '@/lib/periodo';
import { euros } from '@/lib/erp-config';

/** Partes de trabajo: documento interno del técnico, convertible en albarán. */
export default function ErpPartes() {
  const {
    albaranes, isLoading, clients, obras, techRecord, hideRates,
    isSessionTech, effEmail, effName, saveAlbaran, deleteAlbaran,
  } = useAlbaranesTrabajo();

  const [view, setView] = useState('list');
  const [editing, setEditing] = useState(null);
  const [viendo, setViendo] = useState(null);
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [convirtiendo, setConvirtiendo] = useState(null);
  const [facturando, setFacturando] = useState(null);
  const [search, setSearch] = useState('');
  const [periodo, setPeriodo] = useState(SIN_PERIODO);

  const partes = albaranes.filter(esParte);
  const soloAlbaranes = albaranes.filter(a => !esParte(a));

  const estaConvertido = (p) => p.estado === 'convertido' || !!p.albaran_id;
  const delPeriodo = filtrarPeriodo(partes, periodo);
  const pendientes = delPeriodo.filter(p => !estaConvertido(p)).length;
  const convertidos = delPeriodo.filter(estaConvertido).length;

  const filtered = delPeriodo.filter(p =>
    !search ||
    (p.numero || '').toLowerCase().includes(search.toLowerCase()) ||
    (p.titulo || '').toLowerCase().includes(search.toLowerCase()) ||
    (p.client_name || '').toLowerCase().includes(search.toLowerCase())
  ).sort((a, b) => (b.fecha || '').localeCompare(a.fecha || ''));

  const totalImporte = filtered.reduce((s, p) => s + (Number(p.total) || 0), 0);

  const handleDelete = async () => {
    if (!deleteTarget) return;
    try {
      await deleteAlbaran(deleteTarget.id);
      toast.success('Parte eliminado');
    } catch {
      toast.error('Error al eliminar');
    } finally {
      setDeleteTarget(null);
    }
  };

  const convertir = async (payload) => {
    const res = await saveAlbaran(payload, false);
    const nuevo = res?.data?.data || res?.data;
    if (convirtiendo?.id) {
      await saveAlbaran({ estado: 'convertido', albaran_id: nuevo?.id || null }, true, convirtiendo.id);
    }
    toast.success(`Albarán ${payload.numero} creado desde el parte`);
    setConvirtiendo(null);
  };

  if (view === 'form') {
    return (
      <ErpLayout active="partes">
        <AlbaranTrabajoForm
          tipo="parte"
          record={editing}
          prefill={null}
          clients={clients}
          obras={obras}
          existingCount={partes.length}
          isSessionTech={isSessionTech}
          effectiveEmail={effEmail}
          techRecord={techRecord}
          tecnicoNombre={effName}
          hideRates={hideRates}
          onBack={() => { setView('list'); setEditing(null); }}
          onSaved={(payload, isEdit, id) => saveAlbaran(payload, isEdit, id)}
        />
      </ErpLayout>
    );
  }

  return (
    <ErpLayout active="partes">
      <div className="flex items-center justify-between gap-3 mb-5 flex-wrap">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 md:w-14 md:h-14 rounded-xl bg-amber-100 flex items-center justify-center">
            <ClipboardCheck className="h-5 w-5 md:h-7 md:w-7 text-amber-700" />
          </div>
          <div>
            <h1 className="text-xl md:text-3xl font-bold text-slate-800">Partes de trabajo</h1>
            <p className="text-xs md:text-base text-slate-400">Documento interno del técnico · se convierte en albarán para el cliente</p>
          </div>
        </div>
        <Button className="bg-indigo-600 hover:bg-indigo-700 text-white" onClick={() => { setEditing(null); setView('form'); }}>
          <Plus className="h-4 w-4 mr-1" />Nuevo parte
        </Button>
      </div>

      <div className="grid grid-cols-2 lg:grid-cols-3 gap-3 mb-5">
        <Card className="p-4 border-0 shadow-sm">
          <p className="text-2xl md:text-3xl font-bold text-slate-800">{delPeriodo.length}</p>
          <p className="text-xs md:text-base text-slate-500">Partes registrados</p>
        </Card>
        <Card className="p-4 border-0 shadow-sm">
          <p className="text-2xl md:text-3xl font-bold text-amber-700">{pendientes}</p>
          <p className="text-xs md:text-base text-slate-500">Pendientes de albarán</p>
        </Card>
        <Card className="p-4 border-0 shadow-sm">
          <p className="text-2xl md:text-3xl font-bold text-emerald-700">{convertidos}</p>
          <p className="text-xs md:text-base text-slate-500">Convertidos en albarán</p>
        </Card>
      </div>

      <div className="flex gap-3 mb-4 flex-wrap">
        <Input placeholder="Buscar por nº, título o cliente..." value={search} onChange={e => setSearch(e.target.value)} className="bg-white md:h-11 flex-1 min-w-[200px]" />
        <FiltroPeriodo value={periodo} onChange={setPeriodo} registros={partes} />
      </div>

      {isLoading ? (
        <div className="flex justify-center py-12"><Loader2 className="h-6 w-6 animate-spin text-slate-400" /></div>
      ) : filtered.length === 0 ? (
        <Card className="p-10 text-center bg-white border-0 shadow-sm">
          <FileText className="h-10 w-10 text-slate-300 mx-auto mb-2" />
          <p className="text-slate-400 text-sm">{partes.length ? 'Ningún parte coincide con los filtros' : 'No hay partes de trabajo todavía'}</p>
          <Button className="mt-4 bg-indigo-600 hover:bg-indigo-700 text-white" onClick={() => { setEditing(null); setView('form'); }}>
            <Plus className="h-4 w-4 mr-1" />Nuevo parte
          </Button>
        </Card>
      ) : (
        <div className="space-y-3">
          <div className="flex items-center gap-2 flex-wrap">
            <Badge variant="secondary" className="text-xs">{filtered.length} parte{filtered.length !== 1 ? 's' : ''}</Badge>
            {!hideRates && <Badge variant="secondary" className="text-xs">{euros(totalImporte)}</Badge>}
          </div>
          {filtered.map(p => (
            <AlbaranTrabajoCard
              key={p.id}
              albaran={p}
              hideRates={hideRates}
              onVer={setViendo}
              onEdit={(parte) => { setEditing(parte); setView('form'); }}
              onDelete={(parte) => setDeleteTarget(parte)}
              onConvertir={(parte) => setConvirtiendo(parte)}
              onFacturar={(parte) => setFacturando(parte)}
            />
          ))}
        </div>
      )}

      {viendo && (
        <AlbaranTrabajoDetalle
          albaran={viendo}
          hideRates={hideRates}
          onClose={() => setViendo(null)}
          onEdit={(parte) => { setViendo(null); setEditing(parte); setView('form'); }}
        />
      )}

      <DeleteConfirmDialog
        open={!!deleteTarget}
        onOpenChange={(open) => !open && setDeleteTarget(null)}
        title="¿Eliminar parte de trabajo?"
        description="Se eliminará también del módulo Servicios. Esta acción no se puede deshacer."
        onConfirm={handleDelete}
        isLoading={false}
      />

      <ConvertirParteModal
        open={!!convirtiendo}
        parte={convirtiendo}
        albaranes={soloAlbaranes}
        onClose={() => setConvirtiendo(null)}
        onConvertir={convertir}
      />

      {/* El parte puede facturarse directamente, sin pasar por albarán. */}
      <ConvertirDocumentoModal
        open={!!facturando}
        onClose={() => setFacturando(null)}
        origenTipo="albaran"
        origen={facturando}
        solo={['factura']}
        onConvertido={async () => {
          if (facturando?.id) await saveAlbaran({ estado: 'convertido' }, true, facturando.id);
          setFacturando(null);
        }}
      />
    </ErpLayout>
  );
}