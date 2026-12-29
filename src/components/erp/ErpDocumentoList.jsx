import React, { useState } from 'react';
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Loader2, Plus, Search, FileText, Pencil, Trash2, Eye, Send, ArrowRightLeft, Mail, FileUp, Banknote, AlertTriangle } from 'lucide-react';
import { format, parseISO } from 'date-fns';
import { es } from 'date-fns/locale';
import { toast } from 'sonner';
import ErpLayout from '@/components/erp/ErpLayout';
import DocumentoErpForm from '@/components/erp/DocumentoErpForm';
import PresupuestoDetalle from '@/components/erp/PresupuestoDetalle';
import EnviarPresupuestoModal from '@/components/erp/EnviarPresupuestoModal';
import DocumentoErpDetalle from '@/components/erp/DocumentoErpDetalle';
import GenerarPedidoModal from '@/components/erp/GenerarPedidoModal';
import ConvertirDocumentoModal from '@/components/erp/ConvertirDocumentoModal';
import ImportarCorreoModal from '@/components/erp/ImportarCorreoModal';
import ImportarFacturaCompraModal from '@/components/erp/ImportarFacturaCompraModal';
import RegistrarPagoModal from '@/components/erp/RegistrarPagoModal';
import { diasVencidaCompra, pagadoDe, saldoCompra } from '@/lib/finanzas';
import PasarAMenu from '@/components/erp/PasarAMenu';
import PasarAObraModal from '@/components/erp/PasarAObraModal';
import { CONVERSIONES, TIPOS_DOC, pasadoA } from '@/lib/documentos-erp';
import { useErpData } from '@/hooks/useErpData';
import FiltroPeriodo from '@/components/erp/FiltroPeriodo';
import { SIN_PERIODO, filtrarPeriodo } from '@/lib/periodo';
import { DOCS, ESTADOS, euros } from '@/lib/erp-config';
import { siguienteNumero } from '@/lib/numeracion';

const fecha = (f) => {
  if (!f) return '—';
  try { return format(parseISO(f), 'd MMM yyyy', { locale: es }); } catch { return f; }
};

/** Lista genérica de documentos ERP (presupuestos, pedidos o compras). */
export default function ErpDocumentoList({ tipo }) {
  const cfg = DOCS[tipo];
  const { erp, clients, empresa, isLoading, saveDocumento, deleteDocumento, refresh, effectiveEmail, effectiveName, myTechRecord, isSessionTech } = useErpData();
  const [search, setSearch] = useState(() => new URLSearchParams(window.location.search).get('q') || '');
  const [filtro, setFiltro] = useState('all');
  const [periodo, setPeriodo] = useState(SIN_PERIODO);
  const [importandoFactura, setImportandoFactura] = useState(false);
  const [pagando, setPagando] = useState(null);
  const [showForm, setShowForm] = useState(false);
  const [editando, setEditando] = useState(null);
  const [viendo, setViendo] = useState(null);
  const [pedidoDesde, setPedidoDesde] = useState(null);
  const [obraDesde, setObraDesde] = useState(null);
  const [convirtiendo, setConvirtiendo] = useState(null);
  const [destinosPosibles, setDestinosPosibles] = useState(null); // null = los del tipo de documento
  const [enviandoDoc, setEnviandoDoc] = useState(null);
  const [importando, setImportando] = useState(false);

  const seccion = TIPOS_DOC[tipo].lista;
  const todos = erp[seccion] || []; // la numeración cuenta siempre con todos
  const lista = filtrarPeriodo(todos, periodo);
  const estados = ESTADOS[tipo];
  const esPresupuesto = tipo === 'presupuesto';
  const esCompra = tipo === 'compra';
  const companyId = myTechRecord?.company_id || clients[0]?.company_id || '';

  const nombreParte = (d) => esPresupuesto ? (d.cliente_nombre || '—') : (d.proveedor_nombre || '—');
  const estadoDe = (d) => d.estado || d.status || 'borrador';

  const filtered = lista.filter(d => {
    const q = search.toLowerCase();
    const match = !q || (d.numero || '').toLowerCase().includes(q) || nombreParte(d).toLowerCase().includes(q);
    const matchEstado = filtro === 'all' || estadoDe(d) === filtro;
    return match && matchEstado;
  });

  const cambiarEstado = async (d, nuevo) => {
    try {
      await saveDocumento(tipo, esPresupuesto ? { status: nuevo } : { estado: nuevo }, d.id);
    } catch (e) {
      toast.error(e.message || 'No se pudo actualizar');
    }
  };

  const borrar = async (d) => {
    if (!window.confirm(`¿Eliminar ${d.numero}?`)) return;
    try {
      await deleteDocumento(tipo, d.id);
      toast.success('Eliminado');
    } catch (e) {
      toast.error(e.message || 'No se pudo eliminar');
    }
  };

  const abrirNuevo = () => { setEditando(null); setShowForm(true); };
  const abrirEditar = (d) => { setEditando(d); setShowForm(true); };

  const clienteDe = (d) => clients.find(c => c.id === d.client_id) || null;

  const pasarA = (p, destino) => {
    setViendo(null);
    if (destino === 'pedido') setPedidoDesde(p);
    else if (destino === 'obra') setObraDesde(p);
    else { setDestinosPosibles([destino]); setConvirtiendo(p); }
  };

  // Deja anotado en el presupuesto lo que se ha generado desde él.
  const marcarPasado = async (p, destino, creado) => {
    try {
      await saveDocumento('presupuesto', {
        status: 'convertido',
        destinos: [...(p.destinos || []), { tipo: destino, id: creado?.id || '', numero: creado?.numero || creado?.nombre || '' }],
      }, p.id);
    } catch {
      toast.error('Se ha creado, pero no se pudo actualizar el estado del presupuesto');
    }
  };

  // Los pagos mandan: el estado de la compra se ajusta al importe pagado.
  const guardarPago = async (pagos) => {
    if (!pagando) return;
    const pagado = pagadoDe({ pagos });
    const total = Number(pagando.total) || 0;
    const estado = pagado >= total && total > 0
      ? 'pagada'
      : pagando.estado === 'impagada' ? 'impagada' : pagado > 0 ? 'parcial' : 'pendiente';
    try {
      await saveDocumento('compra', { pagos, importe_pagado: pagado, estado }, pagando.id);
      setPagando(null);
      toast.success('Pagos actualizados');
    } catch (e) {
      toast.error(e.message || 'No se pudieron guardar los pagos');
    }
  };

  const crearDesdeFactura = async (record) => {
    await saveDocumento('compra', {
      ...record,
      numero: siguienteNumero('compra', todos, empresa),
      company_id: companyId,
      created_by_name: effectiveName,
    });
    await refresh();
  };

  return (
    <ErpLayout active={seccion}>
      <div className="flex items-center justify-between gap-3 mb-5">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-indigo-100 flex items-center justify-center">
            <FileText className="h-5 w-5 text-indigo-700" />
          </div>
          <div>
            <h1 className="text-xl md:text-2xl font-bold text-slate-800">{cfg.plural}</h1>
            <p className="text-xs md:text-base text-slate-400">{lista.length} registrados</p>
          </div>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          {esPresupuesto && (
            <Button
              variant="outline"
              onClick={() => setImportando(true)}
              title="Pegar el correo de un cliente"
              className="hidden sm:inline-flex gap-2 border-indigo-200 text-indigo-700 hover:bg-indigo-50 hover:text-indigo-800"
            >
              <Mail className="h-4 w-4" />Pegar correo
            </Button>
          )}
          {esCompra && (
            <Button
              variant="outline"
              onClick={() => setImportandoFactura(true)}
              title="Adjuntar la factura del proveedor y leer sus líneas"
              className="gap-2 border-emerald-200 text-emerald-700 hover:bg-emerald-50 hover:text-emerald-800"
            >
              <FileUp className="h-4 w-4" />Importar factura
            </Button>
          )}
          <Button onClick={abrirNuevo} className="bg-indigo-600 hover:bg-indigo-700 text-white gap-2">
            <Plus className="h-4 w-4" />Nuevo
          </Button>
        </div>
      </div>

      {esPresupuesto && (
        <Button
          variant="outline"
          onClick={() => setImportando(true)}
          className="sm:hidden w-full mb-4 gap-2 border-indigo-200 text-indigo-700 hover:bg-indigo-50 hover:text-indigo-800"
        >
          <Mail className="h-4 w-4" />Pegar correo y crear presupuesto
        </Button>
      )}

      <div>
      <div className="flex gap-3 mb-4 flex-wrap">
        <div className="relative flex-1 min-w-[200px]">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
          <Input value={search} onChange={e => setSearch(e.target.value)} placeholder="Buscar por número o nombre..." className="pl-9 md:h-11 md:text-base bg-white" />
        </div>
        <FiltroPeriodo value={periodo} onChange={setPeriodo} registros={todos} />
        <Select value={filtro} onValueChange={setFiltro}>
          <SelectTrigger className="w-48 md:h-11 md:text-base bg-white"><SelectValue placeholder="Estado" /></SelectTrigger>
          <SelectContent>
            <SelectItem value="all">Todos los estados</SelectItem>
            {Object.entries(estados).map(([k, v]) => <SelectItem key={k} value={k}>{v.label}</SelectItem>)}
          </SelectContent>
        </Select>
      </div>

      <div className="grid grid-cols-2 md:grid-cols-4 gap-3 mb-5">
        {Object.entries(estados).map(([k, v]) => (
          <Card
            key={k}
            onClick={() => setFiltro(filtro === k ? 'all' : k)}
            className={`p-3 border-0 shadow-sm text-center cursor-pointer hover:shadow-md transition-shadow ${filtro === k ? 'ring-2 ring-indigo-400' : ''}`}
          >
            <p className="text-xl md:text-3xl font-bold text-slate-800">{lista.filter(d => estadoDe(d) === k).length}</p>
            <p className="text-[11px] md:text-sm text-slate-500 mt-0.5">{v.label}</p>
          </Card>
        ))}
      </div>

      {isLoading ? (
        <div className="flex justify-center py-12"><Loader2 className="h-6 w-6 animate-spin text-slate-400" /></div>
      ) : filtered.length === 0 ? (
        <Card className="p-12 text-center border-0 shadow-sm">
          <FileText className="h-12 w-12 text-slate-300 mx-auto mb-3" />
          <p className="text-slate-500 md:text-lg">No hay {cfg.plural.toLowerCase()} que mostrar</p>
          <Button onClick={abrirNuevo} className="mt-4 bg-indigo-600 hover:bg-indigo-700 text-white">
            <Plus className="h-4 w-4 mr-2" />Crear {cfg.label.toLowerCase()}
          </Button>
        </Card>
      ) : (
        <div className="grid grid-cols-1 xl:grid-cols-2 gap-2">
          {filtered.map(d => {
            const conf = estados[estadoDe(d)] || Object.values(estados)[0];
            return (
              <Card
                key={d.id}
                onClick={() => setViendo(d)}
                className={`p-3.5 border-0 shadow-sm cursor-pointer hover:shadow-md transition-shadow ${esCompra && diasVencidaCompra(d) > 0 ? 'ring-2 ring-red-200 bg-red-50/40' : ''}`}
              >
                <div className="flex flex-col md:flex-row md:items-center gap-3">
                  <div className="md:w-40 md:shrink-0 min-w-0">
                    <p className="font-mono text-sm md:text-base font-semibold text-slate-800 truncate">{d.numero}</p>
                    <p className="text-xs text-slate-400">{fecha(d.fecha)}</p>
                  </div>
                  <div className="flex-1 min-w-0">
                    <p className="text-sm md:text-lg font-medium text-slate-800 truncate">{nombreParte(d)}</p>
                    {esPresupuesto ? (
                      <p className="text-xs md:text-sm text-slate-400 truncate">{d.titulo || 'Sin título'}</p>
                    ) : (
                      <>
                        {(d.num_factura || d.obra_nombre) && (
                          <p className="text-xs md:text-sm text-slate-400 truncate">{d.num_factura ? `Factura ${d.num_factura}` : d.obra_nombre}</p>
                        )}
                        {esCompra && (
                          <div className="text-xs text-slate-500 flex items-center gap-1.5 flex-wrap mt-0.5">
                            <span>Pagado {euros(pagadoDe(d))} · Falta {euros(saldoCompra(d))}</span>
                            {diasVencidaCompra(d) > 0 && (
                              <span className="inline-flex items-center gap-1 text-red-600 font-medium">
                                <AlertTriangle className="h-3 w-3" />Vencida {diasVencidaCompra(d)}d
                              </span>
                            )}
                          </div>
                        )}
                        {esCompra && d.fecha_pago && <p className="text-[11px] text-slate-400">Pago previsto {d.fecha_pago}</p>}
                      </>
                    )}
                  </div>
                  <div className="md:w-28 md:shrink-0">
                    <p className="text-sm md:text-xl font-semibold text-slate-800">{euros(d.total)}</p>
                  </div>
                  <div className="md:w-44 md:shrink-0" onClick={e => e.stopPropagation()}>
                    <Select value={estadoDe(d)} onValueChange={v => cambiarEstado(d, v)}>
                      <SelectTrigger title={estadoDe(d) === 'convertido' ? pasadoA(d) : undefined} className={`h-8 md:h-9 text-xs md:text-sm rounded-full border-0 shadow-none ${conf.color}`}>
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {Object.entries(estados).filter(([k]) => k !== 'convertido' || estadoDe(d) === k).map(([k, v]) => (
                          <SelectItem key={k} value={k}>{k === 'convertido' ? pasadoA(d) : v.label}</SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                  <div className="flex items-center gap-1 md:shrink-0" onClick={e => e.stopPropagation()}>
                    <Button size="sm" variant="ghost" className="h-8 w-8 p-0 text-slate-400 hover:text-indigo-700 hover:bg-indigo-50" title={`Ver ${cfg.label.toLowerCase()}`} onClick={() => setViendo(d)}>
                      <Eye className="h-4 w-4" />
                    </Button>
                    {esPresupuesto && (
                      <>
                        <Button
                          size="sm"
                          variant="ghost"
                          className="h-8 w-8 p-0 text-slate-400 hover:text-indigo-700 hover:bg-indigo-50"
                          title="Enviar al cliente"
                          onClick={() => setEnviandoDoc(d)}
                        >
                          <Send className="h-4 w-4" />
                        </Button>
                        <PasarAMenu presupuesto={d} onElegir={(destino) => pasarA(d, destino)}>
                          <Button size="sm" variant="ghost" className="h-8 w-8 p-0 text-slate-400 hover:text-indigo-700 hover:bg-indigo-50" title="Pasar a pedido, obra, albarán o factura" aria-label="Pasar a">
                            <ArrowRightLeft className="h-4 w-4" />
                          </Button>
                        </PasarAMenu>
                      </>
                    )}
                    {esCompra && (
                      <Button
                        size="sm"
                        variant="ghost"
                        className="h-8 w-8 p-0 text-slate-400 hover:text-emerald-700 hover:bg-emerald-50"
                        title="Registrar pagos"
                        onClick={() => setPagando(d)}
                      >
                        <Banknote className="h-4 w-4" />
                      </Button>
                    )}
                    {!esPresupuesto && (
                      <Button
                        size="sm"
                        variant="ghost"
                        className="h-8 w-8 p-0 text-slate-400 hover:text-indigo-700 hover:bg-indigo-50"
                        title={`Convertir en ${(CONVERSIONES[tipo] || []).map(t => TIPOS_DOC[t].label.toLowerCase()).join(' o ')}`}
                        onClick={() => setConvirtiendo(d)}
                      >
                        <ArrowRightLeft className="h-4 w-4" />
                      </Button>
                    )}
                    <Button size="sm" variant="ghost" className="h-8 w-8 p-0 text-slate-400 hover:text-indigo-700 hover:bg-indigo-50" title="Editar" onClick={() => abrirEditar(d)}>
                      <Pencil className="h-4 w-4" />
                    </Button>
                    <Button size="sm" variant="ghost" className="h-8 w-8 p-0 text-slate-300 hover:text-red-500 hover:bg-red-50" title="Eliminar" onClick={() => borrar(d)}>
                      <Trash2 className="h-4 w-4" />
                    </Button>
                  </div>
                </div>
              </Card>
            );
          })}
        </div>
      )}

      </div>

      <DocumentoErpForm
        tipo={tipo}
        open={showForm}
        onClose={() => setShowForm(false)}
        registro={editando}
        numero={siguienteNumero(tipo, todos, empresa)}
        empresa={empresa}
        clients={clients}
        proveedores={erp.proveedores}
        articulos={erp.articulos}
        familias={erp.familias}
        tecnicoNombre={effectiveName}
        isSessionTech={isSessionTech}
        effectiveEmail={effectiveEmail}
        onSave={(record, id) => saveDocumento(tipo, record, id)}
      />

      {esPresupuesto && importando && (
        <ImportarCorreoModal
          clients={clients}
          onClose={() => setImportando(false)}
          onCreated={async (p) => { await refresh(); setViendo(p); }}
        />
      )}

      {esPresupuesto && (
        <PresupuestoDetalle
          open={!!viendo}
          onClose={() => setViendo(null)}
          presupuesto={viendo}
          client={viendo ? clienteDe(viendo) : null}
          empresa={empresa}
          sessionTechEmail={effectiveEmail}
          onEdit={abrirEditar}
          onSent={refresh}
          onPasarA={pasarA}
        />
      )}

      {obraDesde && (
        <PasarAObraModal
          presupuesto={obraDesde}
          client={clienteDe(obraDesde)}
          companyId={companyId}
          tecnico={myTechRecord}
          onClose={() => setObraDesde(null)}
          onCreada={(obra) => marcarPasado(obraDesde, 'obra', obra)}
        />
      )}

      {esPresupuesto && (
        <EnviarPresupuestoModal
          open={!!enviandoDoc}
          onClose={() => setEnviandoDoc(null)}
          presupuesto={enviandoDoc}
          client={enviandoDoc ? clienteDe(enviandoDoc) : null}
          empresa={empresa}
          sessionTechEmail={effectiveEmail}
          onSent={refresh}
        />
      )}

      {!esPresupuesto && (
        <DocumentoErpDetalle
          open={!!viendo}
          onClose={() => setViendo(null)}
          tipo={tipo}
          documento={viendo}
          proveedor={viendo ? (erp.proveedores || []).find(p => p.id === viendo.proveedor_id) : null}
          onEdit={abrirEditar}
        />
      )}

      <GenerarPedidoModal
        open={!!pedidoDesde}
        onClose={() => setPedidoDesde(null)}
        presupuesto={pedidoDesde}
        proveedores={erp.proveedores}
        articulos={erp.articulos}
        pedidos={erp.pedidos}
        empresa={empresa}
        onCreated={async (record) => {
          const pedido = await saveDocumento('pedido', { ...record, company_id: pedidoDesde.company_id || clienteDe(pedidoDesde)?.company_id || companyId });
          await marcarPasado(pedidoDesde, 'pedido', pedido);
        }}
      />

      <ConvertirDocumentoModal
        open={!!convirtiendo}
        onClose={() => setConvirtiendo(null)}
        origenTipo={tipo}
        origen={convirtiendo}
        solo={destinosPosibles}
        onConvertido={(destino, creado) => (esPresupuesto ? marcarPasado(convirtiendo, destino, creado) : refresh())}
      />

      {esCompra && (
        <ImportarFacturaCompraModal
          open={importandoFactura}
          onClose={() => setImportandoFactura(false)}
          proveedores={erp.proveedores || []}
          isSessionTech={isSessionTech}
          effectiveEmail={effectiveEmail}
          onCreated={crearDesdeFactura}
        />
      )}

      {esCompra && (
        <RegistrarPagoModal
          open={!!pagando}
          onClose={() => setPagando(null)}
          titulo={pagando?.numero}
          total={pagando?.total || 0}
          pagos={pagando?.pagos}
          tipo="pago"
          onSave={guardarPago}
        />
      )}
    </ErpLayout>
  );
}