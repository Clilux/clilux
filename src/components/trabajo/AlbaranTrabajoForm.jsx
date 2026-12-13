import React, { useState, useMemo } from 'react';
import { base44 } from '@/api/base44Client';
import { useQuery } from '@tanstack/react-query';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Badge } from '@/components/ui/badge';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { ChevronLeft, Plus, Trash2, Save, FileDown, Send, PenLine, Loader2, Search, Cloud } from 'lucide-react';
import { toast } from 'sonner';
import { puedeVerEconomia } from '@/lib/permisos-trabajador';
import { format } from 'date-fns';
import { buildAlbaranPDF, imagenADataURL } from '@/lib/albaran-pdf';
import { cargarImagen } from '@/lib/pdf-marca';
import SignaturePad from './SignaturePad';

const UNIDADES = ['ud', 'h', 'kg', 'm', 'm²', 'm³', 'l', 'mes'];

const lineaVacia = () => ({ descripcion: '', cantidad: 1, unidad: 'ud', precio_unitario: 0, descuento: 0, subtotal: 0, stel_product_id: null, stel_tax_id: null });

function round2(n) { return Math.round((Number(n) || 0) * 100) / 100; }

export default function AlbaranTrabajoForm({
  record, prefill, clients, obras, existingCount, isSessionTech, effectiveEmail, techRecord, tecnicoNombre, onBack, onSaved, tipo = 'albaran',
}) {
  const esParte = tipo === 'parte';
  const isEdit = !!record;
  const [createdId, setCreatedId] = useState(null);
  const isEditView = isEdit || !!createdId;

  // Los técnicos de campo no ven tarifas; los administradores sí.
  const hideRates = !puedeVerEconomia(techRecord, !isSessionTech);

  // Empresa emisora: aporta el logo y los datos fiscales al PDF del albarán.
  const companyId = techRecord?.company_id
    || (clients || []).find(c => c.id === (record?.client_id || prefill?.client_id))?.company_id
    || null;
  const { data: empresa = null } = useQuery({
    queryKey: ['albaran-empresa', companyId],
    queryFn: () => base44.entities.Company.filter({ company_id: companyId }).then(r => r[0] || null),
    enabled: !!companyId,
  });

  // ── STEL Order: clientes y artículos ──
  const { data: appSettings } = useQuery({
    queryKey: ['settings', isSessionTech ? 'proxy' : 'direct'],
    queryFn: async () => {
      if (isSessionTech) { const res = await base44.functions.invoke('getCompanyData', { technician_email: effectiveEmail, entity: 'settings' }); return res.data?.data || null; }
      const all = await base44.entities.AppSettings.filter({ setting_key: 'main' });
      return all[0] || null;
    },
  });
  const stelEnabled = appSettings?.integrations?.stel_order?.enabled === true;

  const { data: stelClients = [] } = useQuery({
    queryKey: ['stel-clients', effectiveEmail],
    queryFn: async () => {
      if (!stelEnabled) return [];
      if (isSessionTech) { const res = await base44.functions.invoke('getCompanyData', { technician_email: effectiveEmail, entity: 'stel_proxy', action: 'listClients' }); return res.data?.data || []; }
      const res = await base44.functions.invoke('stelProxy', { action: 'listClients', payload: {} });
      return res.data?.clients || [];
    },
    enabled: stelEnabled,
    retry: false,
    // Si STEL falla, los clientes locales siguen disponibles (integración opcional)
  });

  // Clientes combinados: locales + STEL
  const allClients = useMemo(() => {
    const locals = (clients || []).map(c => ({ ...c, source: 'local' }));
    const stels = stelClients.map(c => ({ ...c, source: 'stel' }));
    return [...locals, ...stels];
  }, [clients, stelClients]);

  const [stelProductSearch, setStelProductSearch] = useState({ open: false, lineIdx: null, query: '' });
  const { data: stelProducts = [], isFetching: searchingProducts } = useQuery({
    queryKey: ['stel-products', stelProductSearch.query],
    queryFn: async () => {
      if (!stelEnabled || !stelProductSearch.query) return [];
      if (isSessionTech) { const res = await base44.functions.invoke('getCompanyData', { technician_email: effectiveEmail, entity: 'stel_proxy', action: 'searchProducts', payload: { query: stelProductSearch.query } }); return res.data?.data || []; }
      const res = await base44.functions.invoke('stelProxy', { action: 'searchProducts', payload: { query: stelProductSearch.query } });
      return res.data?.products || [];
    },
    enabled: stelEnabled && stelProductSearch.open && stelProductSearch.query.length >= 2,
  });
  const [form, setForm] = useState(() => ({
    numero: record?.numero || `${esParte ? 'PART' : 'ALB'}-${new Date().getFullYear()}-${String((existingCount || 0) + 1).padStart(4, '0')}`,
    fecha: record?.fecha || format(new Date(), 'yyyy-MM-dd'),
    titulo: record?.titulo || prefill?.titulo || '',
    client_id: record?.client_id || prefill?.client_id || '',
    client_name: record?.client_name || '',
    client_email: record?.client_email || '',
    client_source: record?.client_source || 'local',
    stel_client_id: record?.stel_client_id || null,
    obra_id: record?.obra_id || '',
    obra_nombre: record?.obra_nombre || '',
    capitulo: record?.capitulo || '',
    lineas: record?.lineas?.length ? record.lineas : (prefill?.lineas?.length ? prefill.lineas : [lineaVacia()]),
    notas: record?.notas || prefill?.notas || '',
    estado: record?.estado || 'borrador',
    firma_url: record?.firma_url || null,
    firmante_nombre: record?.firmante_nombre || '',
    fecha_firma: record?.fecha_firma || null,
    documento_url: record?.documento_url || null,
    incident_id: record?.incident_id || prefill?.incident_id || '',
    stel_albaran_id: record?.stel_albaran_id || null,
    tecnico_nombre: record?.tecnico_nombre || techRecord?.name || tecnicoNombre || '',
  }));
  const [saving, setSaving] = useState(false);
  const [generating, setGenerating] = useState(false);
  const [sending, setSending] = useState(false);
  const [signing, setSigning] = useState(false);
  const [linkingStel, setLinkingStel] = useState(false);
  const [stelClientPicker, setStelClientPicker] = useState({ open: false, query: '' });
  const { data: stelSearchClients = [], isFetching: searchingStelClients } = useQuery({
    queryKey: ['stel-clients-search', stelClientPicker.query],
    queryFn: async () => {
      if (!stelEnabled || !stelClientPicker.query) return [];
      if (isSessionTech) { const res = await base44.functions.invoke('getCompanyData', { technician_email: effectiveEmail, entity: 'stel_proxy', action: 'searchClients', payload: { query: stelClientPicker.query } }); return res.data?.data || []; }
      const res = await base44.functions.invoke('stelProxy', { action: 'searchClients', payload: { query: stelClientPicker.query } });
      return res.data?.clients || [];
    },
    enabled: stelEnabled && stelClientPicker.open && stelClientPicker.query.length >= 2,
  });

  const set = (k, v) => setForm(p => ({ ...p, [k]: v }));

  // Técnico que realiza el albarán: el guardado en el parte o el de la sesión activa.
  const tecnicoDoc = form.tecnico_nombre || techRecord?.name || tecnicoNombre || '';

  // Cálculo de totales
  const totales = useMemo(() => {
    let base = 0, descuentoTotal = 0, total = 0;
    const lineas = form.lineas.map(l => {
      const bruto = (Number(l.cantidad) || 0) * (Number(l.precio_unitario) || 0);
      const dto = bruto * ((Number(l.descuento) || 0) / 100);
      const sub = round2(bruto - dto);
      base += bruto;
      descuentoTotal += dto;
      total += sub;
      return { ...l, subtotal: sub };
    });
    return { lineas, base: round2(base), descuento_total: round2(descuentoTotal), total: round2(total) };
  }, [form.lineas]);

  const onClientChange = (clientId) => {
    const c = allClients.find(c => c.id === clientId);
    setForm(p => ({
      ...p,
      client_id: clientId,
      client_name: c?.name || '',
      client_email: c?.email || p.client_email,
      client_source: c?.source || 'local',
      stel_client_id: c?.source === 'stel' ? c.id : null,
    }));
  };

  const onObraChange = (obraId) => {
    const o = obras.find(o => o.id === obraId);
    setForm(p => ({ ...p, obra_id: obraId, obra_nombre: o?.nombre || '' }));
  };

  const updateLinea = (idx, k, v) => {
    setForm(p => ({
      ...p,
      lineas: p.lineas.map((l, i) => (i === idx ? { ...l, [k]: v } : l)),
    }));
  };
  const addLinea = () => setForm(p => ({ ...p, lineas: [...p.lineas, lineaVacia()] }));
  const removeLinea = (idx) => setForm(p => ({ ...p, lineas: p.lineas.filter((_, i) => i !== idx) }));

  // Vincular manualmente el albarán a STEL Order (crea el albarán en STEL y guarda el ID)
  const vincularStel = async (stelClientId) => {
    const id = record?.id || createdId;
    if (!id) { toast.error('Guarda el albarán primero antes de vincularlo a STEL Order'); return; }
    if (!stelClientId) { toast.error('Selecciona un cliente de STEL Order'); return; }
    setLinkingStel(true);
    try {
      const stelLineas = (totales.lineas || []).map(l => ({
        productId: l.stel_product_id || null,
        concepto: l.descripcion,
        cantidad: l.cantidad,
        precio: l.precio_unitario,
        taxId: l.stel_tax_id || null,
      }));
      const withProducts = stelLineas.filter(l => l.productId);
      if (!withProducts.length) {
        toast.error('Ninguna línea tiene un producto de STEL Order vinculado. Usa el botón de búsqueda STEL en cada línea.');
        return;
      }
      const payload = {
        clientId: stelClientId, fecha: form.fecha, titulo: form.titulo,
        lineas: withProducts, notas: form.notas || '',
      };
      let stelResult;
      if (isSessionTech) {
        const res = await base44.functions.invoke('getCompanyData', { technician_email: effectiveEmail, entity: 'stel_proxy', action: 'createAlbaran', payload });
        stelResult = res.data?.data || null;
      } else {
        const res = await base44.functions.invoke('stelProxy', { action: 'createAlbaran', payload });
        stelResult = res.data?.albaran || null;
      }
      if (stelResult?.id) {
        await doSave({ stel_albaran_id: String(stelResult.id) });
        setForm(p => ({ ...p, stel_albaran_id: String(stelResult.id), stel_client_id: stelClientId, client_source: 'stel' }));
        toast.success(`Albarán vinculado a STEL Order (ID: ${stelResult.id})`);
        setStelClientPicker({ open: false, query: '' });
      } else {
        toast.error('STEL Order no devolvió un ID de albarán');
      }
    } catch (e) {
      toast.error('No se pudo vincular a STEL Order: ' + (e.message || ''));
    } finally {
      setLinkingStel(false);
    }
  };

  const buildRecord = (extra = {}) => ({
    numero: form.numero,
    fecha: form.fecha,
    titulo: form.titulo,
    client_id: form.client_id,
    client_name: form.client_name,
    client_email: form.client_email,
    client_source: form.client_source,
    stel_client_id: form.stel_client_id,
    obra_id: form.obra_id || null,
    obra_nombre: form.obra_nombre,
    capitulo: form.capitulo,
    lineas: totales.lineas,
    base_imponible: totales.base,
    descuento_total: totales.descuento_total,
    total: totales.total,
    notas: form.notas,
    incident_id: form.incident_id || null,
    tecnico_nombre: tecnicoDoc,
    tecnico_email: effectiveEmail || '',
    tipo_documento: esParte ? 'parte' : 'albaran',
    ...extra,
  });

  const doSave = async (extra = {}) => {
    if (!form.titulo.trim()) { toast.error('Indica un título'); return null; }
    if (!form.fecha) { toast.error('Indica la fecha'); return null; }
    if (!form.client_name.trim() && !form.client_id) { toast.error('Selecciona un cliente'); return null; }
    setSaving(true);
    try {
      const id = record?.id || createdId;
      const editing = isEdit || !!createdId;
      const payload = buildRecord(extra);
      const res = await onSaved(payload, editing, id);
      const nuevoId = res?.data?.id || res?.data?.data?.id;
      if (!editing && nuevoId) setCreatedId(nuevoId);
      if (res?.data) {
        setForm(p => ({ ...p, ...extra, documento_url: res.data.documento_url || p.documento_url, stel_albaran_id: res.data.stel_albaran_id || p.stel_albaran_id }));
      }
      toast.success(editing ? (esParte ? 'Parte actualizado' : 'Albarán actualizado') : (esParte ? 'Parte creado' : 'Albarán creado'));
      return res;
    } catch (e) {
      toast.error('Error al guardar el documento');
      return null;
    } finally {
      setSaving(false);
    }
  };

  const handleSave = () => doSave();

  const handleFirma = async (dataUrl) => {
    setSigning(true);
    try {
      const blob = await (await fetch(dataUrl)).blob();
      const file = new File([blob], 'firma.png', { type: 'image/png' });
      const { file_url } = await base44.integrations.Core.UploadPublicFile({ file });
      setForm(p => ({ ...p, firma_url: file_url, firmante_nombre: p.firmante_nombre || p.client_name, fecha_firma: new Date().toISOString() }));
      toast.success('Firma guardada. Pulsa "Guardar" para confirmar.');
    } catch {
      toast.error('Error al guardar la firma');
    } finally {
      setSigning(false);
    }
  };

  const generarPDF = async () => {
    setGenerating(true);
    try {
      const firmaDataUrl = await imagenADataURL(form.firma_url);
      const logo = await cargarImagen(empresa?.logo_url);
      const doc = buildAlbaranPDF({
        albaran: { ...form, tecnico_nombre: tecnicoDoc },
        lineas: totales.lineas,
        hideRates,
        firmaDataUrl,
        empresa,
        logo,
      });
      const file = new File([doc.output('blob')], `albaran_${form.numero || 'borrador'}.pdf`, { type: 'application/pdf' });
      const { file_url } = await base44.integrations.Core.UploadPublicFile({ file });
      setForm(p => ({ ...p, documento_url: file_url }));
      await doSave({ documento_url: file_url });
      doc.save(`albaran_${form.numero}.pdf`);
      toast.success('PDF generado y guardado');
    } catch (e) {
      toast.error('Error al generar el PDF');
    } finally {
      setGenerating(false);
    }
  };

  const enviarAlCliente = async () => {
    if (!form.client_email) { toast.error('El cliente no tiene email'); return; }
    setSending(true);
    try {
      let docUrl = form.documento_url;
      if (!docUrl) {
        // generar PDF si no existe
        setGenerating(true);
        const firmaDataUrl = await imagenADataURL(form.firma_url);
        const logo = await cargarImagen(empresa?.logo_url);
        const doc = buildAlbaranPDF({
          albaran: { ...form, tecnico_nombre: tecnicoDoc },
          lineas: totales.lineas,
          hideRates,
          firmaDataUrl,
          empresa,
          logo,
        });
        const file = new File([doc.output('blob')], `albaran_${form.numero || 'borrador'}.pdf`, { type: 'application/pdf' });
        const up = await base44.integrations.Core.UploadPublicFile({ file });
        docUrl = up.file_url;
        setForm(p => ({ ...p, documento_url: docUrl }));
        setGenerating(false);
      }
      await base44.integrations.Core.SendEmail({
        to: form.client_email,
        subject: `Albarán ${form.numero} - ${form.titulo}`,
        body: `Estimado cliente,\n\nLe adjuntamos el enlace a su albarán de trabajo Nº ${form.numero} con título "${form.titulo}".${hideRates ? '' : ` por un importe total de ${totales.total.toFixed(2)}€.`}\n\nRealizado por: ${tecnicoDoc || '—'}\n\nPuede consultarlo en el siguiente enlace:\n${docUrl}\n\nAtentamente.`,
      });
      await doSave({ estado: 'enviado', documento_url: docUrl });
      toast.success('Albarán enviado al cliente');
    } catch (e) {
      toast.error('Error al enviar el email');
    } finally {
      setSending(false);
    }
  };

  return (
    <div className="max-w-4xl mx-auto p-4 md:p-6 pb-24">
      <button onClick={onBack} className="flex items-center gap-1 text-slate-400 hover:text-slate-700 text-sm mb-4">
        <ChevronLeft className="h-4 w-4" />{esParte ? 'Volver a partes' : 'Volver a albaranes'}
      </button>

      <h1 className="text-xl font-bold text-slate-800 mb-4">
        {esParte ? (isEditView ? 'Editar parte de trabajo' : 'Nuevo parte de trabajo') : (isEditView ? 'Editar albarán' : 'Nuevo albarán de trabajo')}
      </h1>

      {esParte && (
        <p className="text-sm text-amber-700 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2 mb-4">
          Documento interno del técnico. No se envía al cliente: para entregarlo, conviértelo en albarán.
        </p>
      )}

      {/* Datos generales */}
      <Card className="p-4 bg-white border-0 shadow-sm mb-4 space-y-4">
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <div>
            <Label className="text-xs">{esParte ? 'Nº parte' : 'Nº albarán'}</Label>
            <Input value={form.numero} onChange={e => set('numero', e.target.value)} className="mt-1" />
          </div>
          <div>
            <Label className="text-xs">Fecha</Label>
            <Input type="date" value={form.fecha} onChange={e => set('fecha', e.target.value)} className="mt-1" />
          </div>
          <div>
            <Label className="text-xs">Capítulo</Label>
            <Input value={form.capitulo} onChange={e => set('capitulo', e.target.value)} placeholder="Ej: Suministros" className="mt-1" />
          </div>
        </div>
        <div>
          <Label className="text-xs">Título / concepto</Label>
          <Input value={form.titulo} onChange={e => set('titulo', e.target.value)} placeholder="Descripción del trabajo" className="mt-1" />
        </div>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div>
            <Label className="text-xs">Cliente {stelEnabled && <span className="text-blue-500">(local + STEL)</span>}</Label>
            {allClients.length > 0 ? (
              <Select value={form.client_id} onValueChange={onClientChange}>
                <SelectTrigger className="mt-1 bg-white"><SelectValue placeholder="Selecciona cliente" /></SelectTrigger>
                <SelectContent>
                  {allClients.map(c => (
                    <SelectItem key={`${c.source}-${c.id}`} value={c.id}>
                      <span className="flex items-center gap-2">
                        {c.name}
                        {c.source === 'stel' && <Badge variant="outline" className="text-[9px] py-0 px-1 text-blue-600 border-blue-300">STEL</Badge>}
                      </span>
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            ) : (
              <Input value={form.client_name} onChange={e => set('client_name', e.target.value)} placeholder="Nombre del cliente" className="mt-1" />
            )}
          </div>
          {!esParte && (
            <div>
              <Label className="text-xs">Email cliente (para envío)</Label>
              <Input type="email" value={form.client_email} onChange={e => set('client_email', e.target.value)} placeholder="cliente@email.com" className="mt-1" />
            </div>
          )}
        </div>
        <div>
          <Label className="text-xs">Obra vinculada (genera gasto)</Label>
          <Select value={form.obra_id || 'none'} onValueChange={v => onObraChange(v === 'none' ? '' : v)}>
            <SelectTrigger className="mt-1 bg-white"><SelectValue placeholder="Sin obra" /></SelectTrigger>
            <SelectContent>
              <SelectItem value="none">Sin obra vinculada</SelectItem>
              {obras.map(o => <SelectItem key={o.id} value={o.id}>{o.nombre}</SelectItem>)}
            </SelectContent>
          </Select>
        </div>
      </Card>

      {/* Líneas */}
      <Card className="p-4 bg-white border-0 shadow-sm mb-4">
        <div className="flex items-center justify-between mb-3">
          <h3 className="font-semibold text-slate-700">Líneas</h3>
          <Button size="sm" variant="outline" onClick={addLinea}><Plus className="h-4 w-4 mr-1" />Añadir línea</Button>
        </div>
        <div className="space-y-3">
          {totales.lineas.map((l, idx) => (
            <div key={idx} className="border border-slate-100 rounded-lg p-3 bg-slate-50/50">
              <div className="flex items-start gap-2">
                <Input
                  value={l.descripcion}
                  onChange={e => updateLinea(idx, 'descripcion', e.target.value)}
                  placeholder="Descripción de la línea"
                  className="flex-1 bg-white"
                />
                {stelEnabled && (
                  <Button size="icon" variant="outline" className="shrink-0 text-blue-600 border-blue-200 hover:bg-blue-50" title="Buscar en STEL Order"
                    onClick={() => setStelProductSearch({ open: true, lineIdx: idx, query: '' })}>
                    <Cloud className="h-4 w-4" />
                  </Button>
                )}
                <Button size="icon" variant="ghost" className="text-red-400 hover:text-red-600 shrink-0" onClick={() => removeLinea(idx)}>
                  <Trash2 className="h-4 w-4" />
                </Button>
              </div>
              {l.stel_product_id && (
                <Badge variant="outline" className="text-[9px] py-0 px-1 text-blue-600 border-blue-300 mt-1">STEL: {l.stel_product_ref || 'producto'}</Badge>
              )}
              <div className={`grid gap-2 mt-2 ${hideRates ? 'grid-cols-2 md:grid-cols-2' : 'grid-cols-2 md:grid-cols-5'}`}>
                <div>
                  <Label className="text-[10px] text-slate-400">Cantidad</Label>
                  <Input type="number" min="0" step="0.01" value={l.cantidad} onChange={e => updateLinea(idx, 'cantidad', parseFloat(e.target.value) || 0)} className="bg-white" />
                </div>
                <div>
                  <Label className="text-[10px] text-slate-400">Unidad</Label>
                  <Select value={l.unidad} onValueChange={v => updateLinea(idx, 'unidad', v)}>
                    <SelectTrigger className="bg-white"><SelectValue /></SelectTrigger>
                    <SelectContent>
                      {UNIDADES.map(u => <SelectItem key={u} value={u}>{u}</SelectItem>)}
                    </SelectContent>
                  </Select>
                </div>
                {!hideRates && (
                  <>
                    <div>
                      <Label className="text-[10px] text-slate-400">Precio €</Label>
                      <Input type="number" min="0" step="0.01" value={l.precio_unitario} onChange={e => updateLinea(idx, 'precio_unitario', parseFloat(e.target.value) || 0)} className="bg-white" />
                    </div>
                    <div>
                      <Label className="text-[10px] text-slate-400">Dto. %</Label>
                      <Input type="number" min="0" max="100" step="0.1" value={l.descuento} onChange={e => updateLinea(idx, 'descuento', parseFloat(e.target.value) || 0)} className="bg-white" />
                    </div>
                    <div>
                      <Label className="text-[10px] text-slate-400">Subtotal</Label>
                      <div className="h-9 flex items-center px-3 rounded-md bg-white border border-slate-200 text-sm font-semibold text-slate-700">
                        {(l.subtotal || 0).toFixed(2)}€
                      </div>
                    </div>
                  </>
                )}
              </div>
            </div>
          ))}
        </div>
        {/* Totales */}
        {!hideRates && (
        <div className="mt-4 pt-3 border-t border-slate-100 flex flex-col items-end gap-1">
          <div className="flex gap-6 text-sm text-slate-500"><span>Base:</span><span>{totales.base.toFixed(2)}€</span></div>
          {totales.descuento_total > 0 && (
            <div className="flex gap-6 text-sm text-slate-500"><span>Descuento:</span><span>-{totales.descuento_total.toFixed(2)}€</span></div>
          )}
          <div className="flex gap-6 text-base font-bold text-slate-800"><span>TOTAL:</span><span>{totales.total.toFixed(2)}€</span></div>
        </div>
        )}
      </Card>

      {/* Firma */}
      {!esParte && (
      <Card className="p-4 bg-white border-0 shadow-sm mb-4">
        <h3 className="font-semibold text-slate-700 mb-1 flex items-center gap-2"><PenLine className="h-4 w-4 text-blue-600" />Firma del cliente</h3>
        {form.firma_url ? (
          <div className="space-y-3">
            <img src={form.firma_url} alt="Firma" className="max-h-28 rounded-lg border border-slate-200 bg-white p-2" />
            <Input value={form.firmante_nombre} onChange={e => set('firmante_nombre', e.target.value)} placeholder="Nombre del firmante" className="max-w-xs" />
            <Button size="sm" variant="outline" onClick={() => set('firma_url', null)}>Rehacer firma</Button>
          </div>
        ) : (
          <SignaturePad onSave={handleFirma} />
        )}
        {signing && <p className="text-xs text-slate-400 mt-2 flex items-center gap-1"><Loader2 className="h-3 w-3 animate-spin" />Guardando firma...</p>}
      </Card>
      )}

      {/* Notas */}
      <Card className="p-4 bg-white border-0 shadow-sm mb-4">
        <Label className="text-xs">Notas</Label>
        <Textarea value={form.notas} onChange={e => set('notas', e.target.value)} rows={2} className="mt-1" />
      </Card>

      {/* Acciones */}
      <div className="flex flex-wrap gap-2 sticky bottom-0 bg-slate-50/90 backdrop-blur p-3 -mx-4 md:mx-0 rounded-t-xl border-t border-slate-200">
        <Button onClick={handleSave} disabled={saving} className="bg-blue-600 hover:bg-blue-700 text-white">
          {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4 mr-1" />}
          {isEditView ? (esParte ? 'Guardar parte' : 'Guardar') : (esParte ? 'Crear parte' : 'Crear albarán')}
        </Button>
        {!esParte && (
          <>
            <Button variant="outline" onClick={generarPDF} disabled={generating}>
              {generating ? <Loader2 className="h-4 w-4 animate-spin" /> : <FileDown className="h-4 w-4 mr-1" />}
              Generar PDF
            </Button>
            <Button variant="outline" onClick={enviarAlCliente} disabled={sending || generating}>
              {sending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4 mr-1" />}
              Enviar al cliente
            </Button>
          </>
        )}
        {stelEnabled && isEditView && !esParte && (
          form.stel_albaran_id ? (
            <Badge variant="outline" className="text-green-600 border-green-300 bg-green-50 px-3 py-1.5">
              <Cloud className="h-3.5 w-3.5 mr-1" />Vinculado STEL #{form.stel_albaran_id}
            </Badge>
          ) : (
            <Button variant="outline" onClick={() => {
              if (form.stel_client_id) vincularStel(form.stel_client_id);
              else setStelClientPicker({ open: true, query: '' });
            }} disabled={linkingStel} className="text-blue-600 border-blue-200 hover:bg-blue-50">
              {linkingStel ? <Loader2 className="h-4 w-4 animate-spin" /> : <Cloud className="h-4 w-4 mr-1" />}
              Vincular con STEL Order
            </Button>
          )
        )}
        <Button variant="ghost" onClick={onBack}>Cancelar</Button>
      </div>

      {/* Modal búsqueda productos STEL */}
      {stelProductSearch.open && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4" onClick={() => setStelProductSearch({ open: false, lineIdx: null, query: '' })}>
          <Card className="p-4 bg-white w-full max-w-lg max-h-[80vh] flex flex-col" onClick={e => e.stopPropagation()}>
            <div className="flex items-center gap-2 mb-3">
              <Search className="h-4 w-4 text-blue-600" />
              <h3 className="font-semibold text-slate-800 text-sm">Buscar en STEL Order</h3>
            </div>
            <Input
              autoFocus
              value={stelProductSearch.query}
              onChange={e => setStelProductSearch(p => ({ ...p, query: e.target.value }))}
              placeholder="Nombre o referencia del artículo..."
              className="mb-3"
            />
            <div className="flex-1 overflow-y-auto space-y-1">
              {searchingProducts && <div className="flex justify-center py-4"><Loader2 className="h-5 w-5 animate-spin text-slate-400" /></div>}
              {!searchingProducts && stelProductSearch.query.length >= 2 && stelProducts.length === 0 && (
                <p className="text-center text-sm text-slate-400 py-4">Sin resultados</p>
              )}
              {stelProducts.map(p => (
                <button key={`${p.type}-${p.id}`} type="button"
                  className="w-full text-left p-2.5 rounded-lg hover:bg-blue-50 border border-slate-100 transition-colors"
                  onClick={() => {
                    const idx = stelProductSearch.lineIdx;
                    updateLinea(idx, 'descripcion', p.name);
                    updateLinea(idx, 'precio_unitario', p.price || 0);
                    updateLinea(idx, 'stel_product_id', p.id);
                    updateLinea(idx, 'stel_tax_id', p.taxId);
                    updateLinea(idx, 'stel_product_ref', p.reference);
                    setStelProductSearch({ open: false, lineIdx: null, query: '' });
                    toast.success(`Producto "${p.name}" añadido`);
                  }}>
                  <div className="flex items-center justify-between">
                    <div>
                      <p className="text-sm font-medium text-slate-800">{p.name}</p>
                      <p className="text-xs text-slate-400">{p.reference} · {p.type === 'service' ? 'Servicio' : 'Producto'}</p>
                    </div>
                    {!hideRates && <span className="text-sm font-semibold text-slate-700">{(p.price || 0).toFixed(2)}€</span>}
                  </div>
                </button>
              ))}
            </div>
            <Button variant="ghost" size="sm" className="mt-2" onClick={() => setStelProductSearch({ open: false, lineIdx: null, query: '' })}>Cerrar</Button>
          </Card>
        </div>
      )}

      {/* Modal: seleccionar cliente STEL para vincular */}
      {stelClientPicker.open && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4" onClick={() => setStelClientPicker({ open: false, query: '' })}>
          <Card className="p-4 bg-white w-full max-w-lg max-h-[80vh] flex flex-col" onClick={e => e.stopPropagation()}>
            <div className="flex items-center gap-2 mb-3">
              <Cloud className="h-4 w-4 text-blue-600" />
              <h3 className="font-semibold text-slate-800 text-sm">Vincular con cliente de STEL Order</h3>
            </div>
            <p className="text-xs text-slate-500 mb-3">Busca el cliente en STEL Order para crear el albarán allí.</p>
            <Input
              autoFocus
              value={stelClientPicker.query}
              onChange={e => setStelClientPicker(p => ({ ...p, query: e.target.value }))}
              placeholder="Nombre o CIF del cliente en STEL..."
              className="mb-3"
            />
            <div className="flex-1 overflow-y-auto space-y-1">
              {searchingStelClients && <div className="flex justify-center py-4"><Loader2 className="h-5 w-5 animate-spin text-slate-400" /></div>}
              {!searchingStelClients && stelClientPicker.query.length >= 2 && stelSearchClients.length === 0 && (
                <p className="text-center text-sm text-slate-400 py-4">Sin resultados</p>
              )}
              {stelSearchClients.map(c => (
                <button key={`stel-${c.id}`} type="button"
                  className="w-full text-left p-2.5 rounded-lg hover:bg-blue-50 border border-slate-100 transition-colors"
                  onClick={() => vincularStel(String(c.id))}>
                  <div className="flex items-center justify-between">
                    <div>
                      <p className="text-sm font-medium text-slate-800">{c.name || c.tradeName}</p>
                      {c.fiscalId && <p className="text-xs text-slate-400">CIF: {c.fiscalId}</p>}
                      {c.email && <p className="text-xs text-slate-400">{c.email}</p>}
                    </div>
                    <Badge variant="outline" className="text-[9px] py-0 px-1 text-blue-600 border-blue-300">STEL</Badge>
                  </div>
                </button>
              ))}
            </div>
            <Button variant="ghost" size="sm" className="mt-2" onClick={() => setStelClientPicker({ open: false, query: '' })}>Cerrar</Button>
          </Card>
        </div>
      )}
    </div>
  );
}