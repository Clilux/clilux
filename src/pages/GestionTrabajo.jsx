import React, { useState, useEffect } from 'react';
import { base44 } from '@/api/base44Client';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Plus, FileText, Loader2 } from 'lucide-react';
import { toast } from 'sonner';
import TechnicianSidebar from '@/components/horario/TechnicianSidebar';
import AlbaranTrabajoCard from '@/components/trabajo/AlbaranTrabajoCard';
import AlbaranTrabajoForm from '@/components/trabajo/AlbaranTrabajoForm';
import DeleteConfirmDialog from '@/components/ui/DeleteConfirmDialog';
import ConvertirParteModal from '@/components/trabajo/ConvertirParteModal';
import { puedeVerEconomia } from '@/lib/permisos-trabajador';
import { esParte } from '@/lib/partes';

export default function GestionTrabajo() {
  const queryClient = useQueryClient();
  const [view, setView] = useState('list'); // list | form
  const [editing, setEditing] = useState(null);
  const [prefill, setPrefill] = useState(null);
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [search, setSearch] = useState('');
  const [vista, setVista] = useState('partes'); // partes | albaranes
  const [formTipo, setFormTipo] = useState('parte');
  const [convirtiendo, setConvirtiendo] = useState(null);

  const sessionTechEmail = sessionStorage.getItem('technician_email');
  const isSessionTech = !!sessionTechEmail;
  const effectiveEmail = sessionTechEmail;

  const { data: base44User } = useQuery({
    queryKey: ['current-user'],
    queryFn: () => base44.auth.me(),
    enabled: !isSessionTech,
    retry: false,
  });
  const effEmail = isSessionTech ? effectiveEmail : base44User?.email;

  // Ficha de técnico (para sidebar + creador)
  const { data: techRecord } = useQuery({
    queryKey: ['me-trabajo', effEmail],
    queryFn: async () => {
      if (!effEmail) return null;
      if (isSessionTech) {
        const res = await base44.functions.invoke('getCompanyData', { technician_email: effEmail, entity: 'me' });
        return res.data?.data || null;
      }
      const all = await base44.entities.Technician.list();
      return all.find(t => t.email === effEmail || t.user_email === effEmail) || null;
    },
    enabled: !!effEmail,
  });
  const isAdmin = (!isSessionTech && base44User?.role === 'admin') || techRecord?.is_admin === true;
  // Los técnicos de campo no ven tarifas; jefe de equipo, administración y gerencia sí.
  const hideRates = !puedeVerEconomia(techRecord, isAdmin);

  const proxyCall = async (payload) => base44.functions.invoke('getCompanyData', { technician_email: effEmail, ...payload });

  const { data: albaranes = [], isLoading } = useQuery({
    queryKey: ['albaranes-trabajo', isSessionTech ? 'proxy' : 'direct', effEmail],
    queryFn: async () => {
      if (!effEmail) return [];
      if (isSessionTech) {
        const res = await proxyCall({ entity: 'albaran_trabajo_list' });
        return res.data?.data || [];
      }
      const all = await base44.entities.AlbaranTrabajo.list('-fecha');
      return all.filter(a => a.company_id === techRecord?.company_id || a.tecnico_email === effEmail || (base44User?.role === 'admin'));
    },
    enabled: !!effEmail,
  });

  const { data: clients = [] } = useQuery({
    queryKey: ['clients', isSessionTech ? 'proxy' : 'direct'],
    queryFn: async () => {
      if (isSessionTech) { const res = await proxyCall({ entity: 'clients' }); return res.data?.data || []; }
      return base44.entities.Client.list();
    },
  });

  const { data: obras = [] } = useQuery({
    queryKey: ['obras', isSessionTech ? 'proxy' : 'direct'],
    queryFn: async () => {
      if (isSessionTech) { const res = await proxyCall({ entity: 'obras' }); return res.data?.data || []; }
      return base44.entities.Obra.list();
    },
  });

  // Prefill desde URL (?new=1&client_id=..&titulo=..&incident_id=..)
  useEffect(() => {
    const p = new URLSearchParams(window.location.search);
    if (p.get('new') === '1') {
      // Prefill enriquecido (parte de trabajo desde una incidencia) guardado en sesión
      let stored = null;
      try {
        const raw = sessionStorage.getItem('albaran_prefill');
        if (raw) { stored = JSON.parse(raw); sessionStorage.removeItem('albaran_prefill'); }
      } catch { /* prefill inválido */ }
      setPrefill(stored || {
        client_id: p.get('client_id') || '',
        titulo: p.get('titulo') || '',
        incident_id: p.get('incident_id') || '',
      });
      setView('form');
    }
  }, []);

  const saveAlbaran = async (payload, isEdit, id) => {
    if (isSessionTech) {
      if (isEdit) {
        const res = await proxyCall({ entity: 'albaran_trabajo_update', record_id: id, updates: payload });
        queryClient.invalidateQueries({ queryKey: ['albaranes-trabajo'] });
        return res.data;
      }
      const res = await proxyCall({ entity: 'albaran_trabajo_create', record: payload });
      queryClient.invalidateQueries({ queryKey: ['albaranes-trabajo'] });
      return res.data;
    }
    if (isEdit) {
      const data = await base44.entities.AlbaranTrabajo.update(id, payload);
      queryClient.invalidateQueries({ queryKey: ['albaranes-trabajo'] });
      return { data };
    }
    const data = await base44.entities.AlbaranTrabajo.create({ ...payload, company_id: techRecord?.company_id });
    queryClient.invalidateQueries({ queryKey: ['albaranes-trabajo'] });
    return { data };
  };

  const handleSaved = async (payload, isEdit, id) => {
    return await saveAlbaran(payload, isEdit, id);
  };

  const handleDelete = async () => {
    if (!deleteTarget) return;
    try {
      if (isSessionTech) {
        await proxyCall({ entity: 'albaran_trabajo_delete', record_id: deleteTarget.id });
      } else {
        await base44.entities.AlbaranTrabajo.delete(deleteTarget.id);
      }
      queryClient.invalidateQueries({ queryKey: ['albaranes-trabajo'] });
      toast.success('Documento eliminado');
    } catch {
      toast.error('Error al eliminar');
    } finally {
      setDeleteTarget(null);
    }
  };

  // El parte es interno: al convertirlo se crea el albarán del cliente y el
  // parte queda marcado como convertido.
  const convertirParte = async (payload) => {
    try {
      const res = await saveAlbaran(payload, false);
      const nuevo = res?.data?.data || res?.data;
      if (convirtiendo?.id) {
        await saveAlbaran({ estado: 'convertido', albaran_id: nuevo?.id || null }, true, convirtiendo.id);
      }
      toast.success(`Albarán ${payload.numero} creado desde el parte`);
      setConvirtiendo(null);
      setVista('albaranes');
    } catch {
      toast.error('No se pudo convertir el parte');
    }
  };

  const handleLogout = () => {
    sessionStorage.removeItem('technician_email');
    if (isSessionTech) window.location.href = '/';
    else base44.auth.logout('/');
  };

  const partes = albaranes.filter(esParte);
  const albaranesDoc = albaranes.filter(a => !esParte(a));
  const listaBase = vista === 'partes' ? partes : albaranesDoc;

  const filtered = listaBase.filter(a =>
    !search ||
    (a.numero || '').toLowerCase().includes(search.toLowerCase()) ||
    (a.titulo || '').toLowerCase().includes(search.toLowerCase()) ||
    (a.client_name || '').toLowerCase().includes(search.toLowerCase())
  ).sort((a, b) => (b.fecha || '').localeCompare(a.fecha || ''));

  if (view === 'form') {
    return (
      <div className="md:flex min-h-screen bg-slate-50">
        <div className="hidden md:block"><TechnicianSidebar isSessionTech={isSessionTech} isAdmin={isAdmin} isLoading={false} onLogout={handleLogout} techEmail={effEmail} /></div>
        <div className="flex-1 overflow-y-auto">
          <AlbaranTrabajoForm
            tipo={formTipo}
            record={editing}
            prefill={prefill}
            clients={clients}
            obras={obras}
            existingCount={formTipo === 'parte' ? partes.length : albaranesDoc.length}
            isSessionTech={isSessionTech}
            effectiveEmail={effEmail}
            techRecord={techRecord}
            tecnicoNombre={techRecord?.name || base44User?.full_name || ''}
            hideRates={hideRates}
            onBack={() => { setView('list'); setEditing(null); setPrefill(null); window.history.replaceState({}, '', '/GestionTrabajo'); }}
            onSaved={handleSaved}
          />
        </div>
      </div>
    );
  }

  return (
    <div className="md:flex min-h-screen bg-slate-50">
      <div className="hidden md:block"><TechnicianSidebar isSessionTech={isSessionTech} isAdmin={isAdmin} isLoading={false} onLogout={handleLogout} techEmail={effEmail} /></div>
      <div className="flex-1 overflow-y-auto p-4 md:p-6 pb-24">
        <div className="max-w-[1400px] mx-auto">
          <div className="flex items-center justify-between mb-5">
            <div>
              <h1 className="text-xl font-bold text-slate-800">Gestión de trabajo</h1>
              <p className="text-sm text-slate-500">Partes de trabajo (internos) y albaranes</p>
            </div>
            <Button className="bg-blue-600 hover:bg-blue-700 text-white" onClick={() => { setEditing(null); setPrefill(null); setFormTipo('parte'); setView('form'); }}>
              <Plus className="h-4 w-4 mr-1" />Nuevo parte
            </Button>
          </div>

          <div className="flex gap-2 mb-4">
            <Button
              size="sm"
              variant={vista === 'partes' ? 'default' : 'outline'}
              className={vista === 'partes' ? 'bg-blue-600 hover:bg-blue-700 text-white' : ''}
              onClick={() => setVista('partes')}
            >
              Partes ({partes.length})
            </Button>
            <Button
              size="sm"
              variant={vista === 'albaranes' ? 'default' : 'outline'}
              className={vista === 'albaranes' ? 'bg-blue-600 hover:bg-blue-700 text-white' : ''}
              onClick={() => setVista('albaranes')}
            >
              Albaranes ({albaranesDoc.length})
            </Button>
          </div>

          <div className="mb-4">
            <Input placeholder="Buscar por nº, título o cliente..." value={search} onChange={e => setSearch(e.target.value)} className="bg-white" />
          </div>

          {isLoading ? (
            <div className="flex justify-center py-12"><Loader2 className="h-6 w-6 animate-spin text-slate-400" /></div>
          ) : filtered.length === 0 ? (
            <Card className="p-10 text-center bg-white border-0 shadow-sm">
              <FileText className="h-10 w-10 text-slate-300 mx-auto mb-2" />
              <p className="text-slate-400 text-sm">
                {vista === 'partes' ? 'No hay partes de trabajo todavía' : 'No hay albaranes todavía'}
              </p>
              {vista === 'partes' && (
                <Button className="mt-4 bg-blue-600 hover:bg-blue-700 text-white" onClick={() => { setEditing(null); setPrefill(null); setFormTipo('parte'); setView('form'); }}>
                  <Plus className="h-4 w-4 mr-1" />Crear el primer parte
                </Button>
              )}
            </Card>
          ) : (
            <div className="space-y-3">
              {filtered.map(a => (
                <AlbaranTrabajoCard
                  key={a.id}
                  albaran={a}
                  hideRates={hideRates}
                  onEdit={(al) => { setEditing(al); setPrefill(null); setFormTipo(esParte(al) ? 'parte' : 'albaran'); setView('form'); }}
                  onDelete={(al) => setDeleteTarget(al)}
                  onConvertir={esParte(a) ? setConvirtiendo : undefined}
                />
              ))}
            </div>
          )}
        </div>
      </div>

      <DeleteConfirmDialog
        open={!!deleteTarget}
        onOpenChange={(open) => !open && setDeleteTarget(null)}
        title="¿Eliminar documento?"
        description="Esta acción no se puede deshacer."
        onConfirm={handleDelete}
        isLoading={false}
      />

      <ConvertirParteModal
        open={!!convirtiendo}
        parte={convirtiendo}
        albaranes={albaranesDoc}
        onClose={() => setConvirtiendo(null)}
        onConvertir={convertirParte}
      />
    </div>
  );
}