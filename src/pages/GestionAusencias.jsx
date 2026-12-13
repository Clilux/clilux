import React, { useState } from 'react';
import { base44 } from '@/api/base44Client';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import TechnicianSidebar from '@/components/horario/TechnicianSidebar';
import { toast } from 'sonner';
import { useNavigate } from 'react-router-dom';
import { createPageUrl } from '@/utils';
import { Plus, CheckCircle, XCircle, Clock, Calendar, Loader2, Trash2, Pencil } from 'lucide-react';
import { notificar } from '@/lib/buzon';
import { format, parseISO } from 'date-fns';
import { es } from 'date-fns/locale';
import SelectorDias from '@/components/vacaciones/SelectorDias';
import CalendarioVacaciones from '@/components/vacaciones/CalendarioVacaciones';
import EditarAusenciaModal from '@/components/vacaciones/EditarAusenciaModal';
import EditVacacionesConfigModal from '@/components/vacaciones/EditVacacionesConfigModal';
import EquipoVacacionesPanel from '@/components/vacaciones/EquipoVacacionesPanel';
import { diasLaborablesDe, diasComprometidos, rangoDeDias } from '@/lib/vacaciones-utils';

const TIPO_LABELS = {
  vacaciones: { label: 'Vacaciones', color: 'bg-blue-100 text-blue-700' },
  baja_medica: { label: 'Baja médica', color: 'bg-red-100 text-red-700' },
  permiso: { label: 'Permiso', color: 'bg-yellow-100 text-yellow-700' },
  asunto_propio: { label: 'Asunto propio', color: 'bg-purple-100 text-purple-700' },
  maternidad_paternidad: { label: 'Mat./Paternidad', color: 'bg-pink-100 text-pink-700' },
  otro: { label: 'Otro', color: 'bg-slate-100 text-slate-700' },
};

const ESTADO_CONFIG = {
  pendiente: { label: 'Pendiente', color: 'bg-amber-100 text-amber-700' },
  aprobada: { label: 'Aprobada', color: 'bg-emerald-100 text-emerald-700' },
  rechazada: { label: 'Rechazada', color: 'bg-red-100 text-red-700' },
};

// ── Componente principal ──────────────────────────────────────────────────────
export default function GestionAusencias() {
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const [showNewDialog, setShowNewDialog] = useState(false);
  const [saving, setSaving] = useState(false);
  const [selectedTechForNew, setSelectedTechForNew] = useState('');
  const [configTech, setConfigTech] = useState(null); // técnico a configurar vacaciones
  const [editingAusencia, setEditingAusencia] = useState(null); // { ausencia, tech, diasOcupados }
  const [newData, setNewData] = useState({
    tipo: 'vacaciones',
    dias: [],
    motivo: '',
  });

  // Soporte tanto para usuarios Base44 como técnicos de sesión
  const sessionTechEmail = sessionStorage.getItem('technician_email');
  const sessionTechName = sessionStorage.getItem('technician_name');
  const isSessionTech = !!sessionTechEmail;

  const { data: currentUser } = useQuery({
    queryKey: ['current-user'],
    queryFn: () => base44.auth.me(),
    enabled: !isSessionTech,
    retry: false,
  });

  const { data: technicians = [] } = useQuery({
    queryKey: isSessionTech ? ['technicians-proxy', sessionTechEmail] : ['technicians'],
    queryFn: async () => {
      if (isSessionTech) {
        const res = await base44.functions.invoke('getCompanyData', { technician_email: sessionTechEmail, entity: 'technicians' });
        return res.data?.data || [];
      }
      return base44.entities.Technician.list('-created_date');
    },
    enabled: isSessionTech || !!currentUser,
  });

  const myEmail = currentUser?.email || sessionTechEmail;
  const myTechRecord = technicians.find(t =>
    t.user_email === myEmail || t.email === myEmail
  );
  const isAdmin = currentUser?.role === 'admin' || myTechRecord?.is_admin === true;
  // Ver las vacaciones de todos los compañeros: gerente o permiso concedido
  const canSeeAll = isAdmin || myTechRecord?.permisos?.ver_vacaciones_todos === true;

  const { data: ausencias = [], isLoading } = useQuery({
    queryKey: ['ausencias', myEmail, isSessionTech ? 'proxy' : 'direct', canSeeAll, myTechRecord?.id],
    queryFn: async () => {
      // Sesión de técnico propio: siempre a través del proxy (RLS no aplica)
      if (isSessionTech) {
        if (canSeeAll) {
          const res = await base44.functions.invoke('getCompanyData', { technician_email: sessionTechEmail, entity: 'ausencias_admin_list' });
          return res.data?.data || [];
        }
        const res = await base44.functions.invoke('getCompanyData', { technician_email: sessionTechEmail, entity: 'ausencias_propias' });
        return res.data?.data || [];
      }
      const all = await base44.entities.Ausencia.list('-fecha_inicio', 200);
      if (!canSeeAll) return all.filter(a => a.technician_email === myEmail);
      // Admin con company_id: solo su empresa
      if (myTechRecord?.company_id) {
        return all.filter(a => {
          const tech = technicians.find(t => t.user_email === a.technician_email || t.email === a.technician_email);
          return tech?.company_id === myTechRecord.company_id;
        });
      }
      if (currentUser?.role === 'admin') return all;
      return all.filter(a => a.technician_email === myEmail);
    },
    enabled: !!myEmail,
  });

  // Técnicos de la empresa (para el panel de equipo)
  const companyTechs = technicians.filter(t =>
    !myTechRecord?.company_id || t.company_id === myTechRecord.company_id
  );

  // Calcular días de vacaciones disponibles (para técnicos)
  const vacacionesConfig = myTechRecord?.vacaciones_anuales ?? 22;
  const vacacionesUsadas = ausencias
    .filter(a => a.tipo === 'vacaciones' && a.estado === 'aprobada' && a.technician_email === myEmail && (a.fecha_inicio || '').startsWith(String(new Date().getFullYear())))
    .reduce((acc, a) => acc + (a.dias_totales || 0), 0);
  // Igual que en el panel del gerente: pactados − disfrutados antes del sistema − aprobados este año
  const vacacionesDisponibles = Math.max(0, vacacionesConfig - (myTechRecord?.vacaciones_dias_usados_anteriores ?? 0) - vacacionesUsadas);

  const pendientes = ausencias.filter(a => a.estado === 'pendiente');
  const aprobadas = ausencias.filter(a => a.estado === 'aprobada');
  const rechazadas = ausencias.filter(a => a.estado === 'rechazada');

  // Días ya comprometidos del trabajador al que se le registra la ausencia
  const targetTechNew = isAdmin && selectedTechForNew
    ? technicians.find(t => t.id === selectedTechForNew)
    : myTechRecord;
  const diasOcupadosDialogo = diasComprometidos(
    ausencias,
    targetTechNew?.email || targetTechNew?.user_email || myEmail,
    diasLaborablesDe(targetTechNew)
  );

  const handleCreate = async () => {
    if (!newData.dias.length) return;
    setSaving(true);
    const rango = rangoDeDias(newData.dias);

    let targetTech = myTechRecord;
    let targetEmail = myEmail;
    if (isAdmin && selectedTechForNew) {
      const t = technicians.find(x => x.id === selectedTechForNew);
      if (t) { targetTech = t; targetEmail = t.email || t.user_email || ''; }
    }

    const record = {
      tipo: newData.tipo,
      dias_solicitados: newData.dias,
      ...rango,
      ...(newData.motivo ? { motivo: newData.motivo } : {}),
      estado: isAdmin ? 'aprobada' : 'pendiente',
    };
    if (isSessionTech) {
      if (targetEmail === sessionTechEmail && !isAdmin) {
        await base44.functions.invoke('getCompanyData', {
          technician_email: sessionTechEmail, entity: 'ausencia_self_create',
          record: { tipo: newData.tipo, ...rango, dias_solicitados: newData.dias, motivo: newData.motivo || undefined },
        });
      } else {
        await base44.functions.invoke('getCompanyData', {
          technician_email: sessionTechEmail, entity: 'ausencia_create', target_email: targetEmail, record,
        });
      }
    } else {
      await base44.entities.Ausencia.create({
        technician_email: targetEmail,
        technician_name: targetTech?.name || currentUser?.full_name || sessionTechName || targetEmail,
        technician_id: targetTech?.id || '',
        company_id: targetTech?.company_id || myTechRecord?.company_id || '',
        ...record,
      });
    }
    queryClient.invalidateQueries({ queryKey: ['ausencias'] });
    toast.success(isAdmin ? 'Ausencia registrada' : 'Solicitud enviada');
    setShowNewDialog(false);
    setSelectedTechForNew('');
    setNewData({ tipo: 'vacaciones', dias: [], motivo: '' });
    setSaving(false);
  };

  const handleEstado = async (ausencia, estado) => {
    if (isSessionTech) {
      await base44.functions.invoke('getCompanyData', { technician_email: sessionTechEmail, entity: 'ausencia_update', record_id: ausencia.id, updates: { estado } });
    } else {
      await base44.entities.Ausencia.update(ausencia.id, { estado });
    }
    queryClient.invalidateQueries({ queryKey: ['ausencias'] });
    notificar('vacacion_resuelta', {
      worker_email: ausencia.technician_email,
      worker_name: ausencia.technician_name,
      estado,
      tipo_aus: ausencia.tipo,
      fecha_inicio: ausencia.fecha_inicio,
      fecha_fin: ausencia.fecha_fin,
    });
    toast.success(estado === 'aprobada' ? 'Aprobada' : 'Rechazada');
  };

  const handleDelete = async (ausencia) => {
    if (!confirm('¿Eliminar esta petición? No se puede deshacer.')) return;
    try {
      if (isSessionTech) {
        await base44.functions.invoke('getCompanyData', { technician_email: sessionTechEmail, entity: 'ausencia_delete', record_id: ausencia.id });
      } else {
        await base44.entities.Ausencia.delete(ausencia.id);
      }
      queryClient.invalidateQueries({ queryKey: ['ausencias'] });
      toast.success('Petición eliminada');
    } catch { toast.error('Error al eliminar'); }
  };

  if (!myEmail) return null;

  const handleLogout = () => {
    sessionStorage.removeItem('technician_email');
    sessionStorage.removeItem('technician_id');
    sessionStorage.removeItem('technician_name');
    localStorage.removeItem('clilux_tech_email');
    localStorage.removeItem('clilux_tech_password');
    navigate(createPageUrl('MenuInicio'));
  };

  const AusenciaCard = ({ ausencia }) => {
    const tipo = TIPO_LABELS[ausencia.tipo] || TIPO_LABELS.otro;
    const estado = ESTADO_CONFIG[ausencia.estado] || ESTADO_CONFIG.pendiente;
    return (
      <Card className="p-4 bg-white border-0 shadow-sm">
        <div className="flex items-start justify-between gap-3">
          <div className="flex-1">
            {isAdmin && (
              <p className="font-semibold text-slate-800 text-sm mb-1">{ausencia.technician_name || ausencia.technician_email}</p>
            )}
            <div className="flex gap-2 mb-2 flex-wrap">
              <Badge className={`${tipo.color} border-0 text-xs`}>{tipo.label}</Badge>
              <Badge className={`${estado.color} border-0 text-xs`}>{estado.label}</Badge>
            </div>
            <p className="text-sm text-slate-600">
              {ausencia.fecha_inicio && format(parseISO(ausencia.fecha_inicio), "d MMM yyyy", { locale: es })}
              {' → '}
              {ausencia.fecha_fin && format(parseISO(ausencia.fecha_fin), "d MMM yyyy", { locale: es })}
              <span className="text-slate-400 ml-2">({ausencia.dias_totales} día{ausencia.dias_totales !== 1 ? 's' : ''})</span>
            </p>
            {ausencia.motivo && <p className="text-xs text-slate-400 mt-1">{ausencia.motivo}</p>}
          </div>
          <div className="flex items-center gap-1 shrink-0">
            {isAdmin && ausencia.estado === 'pendiente' && (
              <>
                <Button size="sm" onClick={() => handleEstado(ausencia, 'aprobada')}
                  className="bg-emerald-600 hover:bg-emerald-700 text-white h-8 px-3">
                  <CheckCircle className="h-3.5 w-3.5 mr-1" />Aprobar
                </Button>
                <Button size="sm" variant="outline" onClick={() => handleEstado(ausencia, 'rechazada')}
                  className="border-red-200 text-red-600 hover:bg-red-50 h-8 px-3">
                  <XCircle className="h-3.5 w-3.5 mr-1" />Rechazar
                </Button>
              </>
            )}
            {isAdmin && (
              <Button size="sm" variant="ghost" className="h-8 px-2 text-xs text-slate-500 hover:text-blue-600"
                title="Corregir los días"
                onClick={() => {
                  const t = technicians.find(x => x.email === ausencia.technician_email || x.user_email === ausencia.technician_email);
                  setEditingAusencia({
                    ausencia,
                    tech: t,
                    diasOcupados: diasComprometidos(ausencias.filter(x => x.id !== ausencia.id), ausencia.technician_email, diasLaborablesDe(t)),
                  });
                }}>
                <Pencil className="h-3.5 w-3.5" />
              </Button>
            )}
            {isAdmin && (
              <Button size="icon" variant="ghost" onClick={() => handleDelete(ausencia)} className="h-8 w-8 text-slate-400 hover:text-red-600" title="Eliminar petición">
                <Trash2 className="h-3.5 w-3.5" />
              </Button>
            )}
          </div>
        </div>
      </Card>
    );
  };

  return (
    <div className="h-screen bg-slate-50 flex overflow-hidden">
      <TechnicianSidebar
        isSessionTech={!!sessionTechEmail}
        isAdmin={isAdmin}
        isLoading={false}
        onLogout={handleLogout}
        techEmail={myEmail}
      />
      <div className="flex-1 overflow-y-auto p-4 md:p-6 pb-24 md:pb-6">
      <div className="max-w-4xl mx-auto">
        <h1 className="text-xl font-bold text-slate-800 mb-5">Ausencias y Vacaciones</h1>

        {/* Stats */}
        <div className="grid grid-cols-2 md:grid-cols-4 gap-4 mb-6">
          <Card className="p-4 bg-white border-0 shadow-sm text-center">
            <p className="text-2xl font-bold text-amber-600">{pendientes.length}</p>
            <p className="text-xs text-slate-500 mt-0.5">Pendientes</p>
          </Card>
          <Card className="p-4 bg-white border-0 shadow-sm text-center">
            <p className="text-2xl font-bold text-emerald-600">{aprobadas.length}</p>
            <p className="text-xs text-slate-500 mt-0.5">Aprobadas</p>
          </Card>
          <Card className="p-4 bg-white border-0 shadow-sm text-center">
            <p className="text-2xl font-bold text-red-500">{rechazadas.length}</p>
            <p className="text-xs text-slate-500 mt-0.5">Rechazadas</p>
          </Card>
          <Card className="p-4 bg-white border-0 shadow-sm text-center">
            <p className={`text-2xl font-bold ${vacacionesDisponibles < 5 ? 'text-red-500' : 'text-blue-600'}`}>
              {vacacionesDisponibles}
            </p>
            <p className="text-xs text-slate-500 mt-0.5">Mis vac. disp.</p>
            <p className="text-xs text-slate-400">(de {vacacionesConfig})</p>
          </Card>
        </div>

        {/* Vacaciones disfrutadas e historial por trabajador — gerente o permiso */}
        {canSeeAll && companyTechs.length > 0 && (
          <div className="mb-4">
            <EquipoVacacionesPanel
              technicians={companyTechs}
              ausencias={ausencias}
              canManage={isAdmin}
              onEditDias={setConfigTech}
            />
          </div>
        )}

        {/* Botón nueva solicitud — visible para cualquier usuario (técnico o admin) */}
        <div className="flex justify-end mb-4">
          <Button onClick={() => setShowNewDialog(true)} className="bg-blue-600 hover:bg-blue-700 text-white">
            <Plus className="h-4 w-4 mr-2" />
            Nueva solicitud
          </Button>
        </div>

        <Tabs defaultValue="lista">
          <TabsList className="mb-4">
            <TabsTrigger value="lista">Lista</TabsTrigger>
            <TabsTrigger value="calendario">Calendario</TabsTrigger>
          </TabsList>

          <TabsContent value="lista">
            {isLoading ? (
              <div className="flex justify-center py-8"><Loader2 className="h-6 w-6 animate-spin text-slate-400" /></div>
            ) : (
              <>
                {pendientes.length > 0 && (
                  <div className="mb-6">
                    <div className="flex items-center gap-2 mb-3">
                      <Clock className="h-4 w-4 text-amber-500" />
                      <h3 className="font-semibold text-slate-700">Pendientes de aprobación</h3>
                      <Badge className="bg-amber-100 text-amber-700 border-0 text-xs">{pendientes.length}</Badge>
                    </div>
                    <div className="space-y-3">
                      {pendientes.map(a => <AusenciaCard key={a.id} ausencia={a} />)}
                    </div>
                  </div>
                )}
                {aprobadas.length > 0 && (
                  <div className="mb-6">
                    <div className="flex items-center gap-2 mb-3">
                      <CheckCircle className="h-4 w-4 text-emerald-500" />
                      <h3 className="font-semibold text-slate-700">Aprobadas</h3>
                    </div>
                    <div className="space-y-3">
                      {aprobadas.map(a => <AusenciaCard key={a.id} ausencia={a} />)}
                    </div>
                  </div>
                )}
                {rechazadas.length > 0 && (
                  <div className="mb-6">
                    <div className="flex items-center gap-2 mb-3">
                      <XCircle className="h-4 w-4 text-red-400" />
                      <h3 className="font-semibold text-slate-700">Rechazadas</h3>
                    </div>
                    <div className="space-y-3">
                      {rechazadas.map(a => <AusenciaCard key={a.id} ausencia={a} />)}
                    </div>
                  </div>
                )}
                {ausencias.length === 0 && (
                  <Card className="p-8 text-center bg-white border-0 shadow-sm">
                    <Calendar className="h-12 w-12 text-slate-300 mx-auto mb-3" />
                    <p className="text-slate-500">No hay solicitudes de ausencia</p>
                    <Button onClick={() => setShowNewDialog(true)} className="mt-4 bg-blue-600 hover:bg-blue-700 text-white">
                      <Plus className="h-4 w-4 mr-2" />Crear solicitud
                    </Button>
                  </Card>
                )}
              </>
            )}
          </TabsContent>

          <TabsContent value="calendario">
            <CalendarioVacaciones ausencias={ausencias} technicians={technicians} />
          </TabsContent>
        </Tabs>

        {/* Dialog nueva solicitud */}
        <Dialog open={showNewDialog} onOpenChange={setShowNewDialog}>
          <DialogContent>
            <DialogHeader>
              <DialogTitle>Nueva solicitud de ausencia</DialogTitle>
            </DialogHeader>
            <div className="space-y-4 pt-2">
              {isAdmin && (
                <div>
                  <Label>Técnico (opcional — para registrar a otro técnico)</Label>
                  <select value={selectedTechForNew} onChange={e => setSelectedTechForNew(e.target.value)}
                    className="w-full h-9 text-sm border border-input rounded-md px-2 bg-background mt-1">
                    <option value="">— Mi propia ausencia —</option>
                    {technicians.map(t => {
                      const email = t.email || t.user_email || '';
                      const vacUsadas = ausencias.filter(a => a.technician_email === email && a.tipo === 'vacaciones' && a.estado === 'aprobada').reduce((s, a) => s + (a.dias_totales || 0), 0);
                      const vacTotal = t.vacaciones_anuales ?? 22;
                      return <option key={t.id} value={t.id}>{t.name} · {vacTotal - vacUsadas}/{vacTotal} días vac. disp.</option>;
                    })}
                  </select>
                </div>
              )}
              {!isAdmin && (
                <div className="p-3 rounded-lg bg-blue-50 border border-blue-200 text-xs text-blue-700">
                  Tienes <strong>{vacacionesDisponibles} días de vacaciones disponibles</strong> de {vacacionesConfig} totales.
                </div>
              )}
              <div>
                <Label>Tipo de ausencia</Label>
                <Select value={newData.tipo} onValueChange={v => setNewData(p => ({ ...p, tipo: v }))}>
                  <SelectTrigger className="mt-1">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {Object.entries(TIPO_LABELS).map(([k, v]) => (
                      <SelectItem key={k} value={k}>{v.label}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div>
                <Label>Marca los días laborables</Label>
                <div className="mt-1">
                  <SelectorDias
                    value={newData.dias}
                    onChange={dias => setNewData(p => ({ ...p, dias }))}
                    diasLaborables={diasLaborablesDe(targetTechNew)}
                    diasOcupados={diasOcupadosDialogo}
                  />
                </div>
              </div>
              {newData.dias.length > 0 && (
                <p className="text-sm text-blue-600 font-medium">
                  {newData.dias.length} día{newData.dias.length !== 1 ? 's' : ''} laborable{newData.dias.length !== 1 ? 's' : ''}
                </p>
              )}
              <div>
                <Label>Motivo / Observaciones</Label>
                <Input value={newData.motivo}
                  onChange={e => setNewData(p => ({ ...p, motivo: e.target.value }))}
                  placeholder="Opcional" className="mt-1" />
              </div>
              <div className="flex justify-end gap-3 pt-2">
                <Button variant="outline" onClick={() => setShowNewDialog(false)}>Cancelar</Button>
                <Button onClick={handleCreate}
                  disabled={!newData.dias.length || saving}
                  className="bg-blue-600 hover:bg-blue-700 text-white">
                  {saving ? <Loader2 className="h-4 w-4 mr-2 animate-spin" /> : <Plus className="h-4 w-4 mr-2" />}
                  Enviar solicitud
                </Button>
              </div>
            </div>
          </DialogContent>
        </Dialog>

        {editingAusencia && (
          <EditarAusenciaModal
            ausencia={editingAusencia.ausencia}
            tech={editingAusencia.tech}
            diasOcupados={editingAusencia.diasOcupados}
            isSessionTech={!!sessionTechEmail}
            effectiveEmail={sessionTechEmail}
            onClose={() => setEditingAusencia(null)}
          />
        )}

        {configTech && (
          <EditVacacionesConfigModal
            tech={configTech}
            isSessionTech={isSessionTech}
            effectiveEmail={sessionTechEmail}
            onClose={() => setConfigTech(null)}
          />
        )}
      </div>
      </div>
    </div>
  );
}