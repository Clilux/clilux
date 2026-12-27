import React, { useState } from 'react';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Plus, Search, Loader2, Receipt, AlertTriangle, TrendingUp, Wallet, Clock, Settings2 } from 'lucide-react';
import { toast } from 'sonner';
import ErpLayout from '@/components/erp/ErpLayout';
import FacturaCard from '@/components/facturas/FacturaCard';
import FacturaDetalle from '@/components/facturas/FacturaDetalle';
import FacturaForm from '@/components/facturas/FacturaForm';
import RectificarModal from '@/components/facturas/RectificarModal';
import EnviarFacturaModal from '@/components/facturas/EnviarFacturaModal';
import FacturaeModal from '@/components/facturas/FacturaeModal';
import AjustesFacturacionModal from '@/components/facturas/AjustesFacturacionModal';
import RegistrarPagoModal from '@/components/erp/RegistrarPagoModal';
import FiltroPeriodo from '@/components/erp/FiltroPeriodo';
import { useErpData } from '@/hooks/useErpData';
import { SIN_PERIODO, filtrarPeriodo } from '@/lib/periodo';
import { ESTADOS_COBRO, estadoCobroFactura, hoy, netoFactura, resumenVentas } from '@/lib/finanzas';
import { euros } from '@/lib/erp-config';
import { descargarFacturaPDF, facturacion } from '@/lib/facturas';

/** Facturas de venta: borradores, emisión, cobros y rectificativas. */
export default function ErpFacturas() {
  const { erp, clients, isLoading, refresh, companyId } = useErpData();
  const [search, setSearch] = useState('');
  const [filtro, setFiltro] = useState('all');
  const [periodo, setPeriodo] = useState(SIN_PERIODO);
  const [modal, setModal] = useState(null); // { tipo, factura }
  const [ocupada, setOcupada] = useState('');

  const facturas = filtrarPeriodo(erp.facturas, periodo);
  const resumen = resumenVentas(facturas);
  const q = search.toLowerCase();
  const visibles = facturas
    .filter(f => (!q || `${f.numero || ''} ${f.cliente_nombre || ''}`.toLowerCase().includes(q))
      && (filtro === 'all' || estadoCobroFactura(f) === filtro))
    .sort((a, b) => (a.status === 'borrador' ? 0 : 1) - (b.status === 'borrador' ? 0 : 1)
      || (b.fecha || '').localeCompare(a.fecha || '')
      || (b.orden_registro || 0) - (a.orden_registro || 0));

  const cerrar = () => setModal(null);
  const abrir = (tipo) => (factura) => setModal({ tipo, factura });

  // Acción sobre una factura de la lista, con su aviso de resultado.
  const hacer = async (f, tarea, mensaje) => {
    setOcupada(f.id);
    try {
      const r = await tarea();
      if (mensaje) toast.success(typeof mensaje === 'function' ? mensaje(r) : mensaje);
      return r;
    } catch (e) {
      toast.error(e.message);
      return null;
    } finally {
      setOcupada('');
      refresh();
    }
  };

  const confirmarEmision = () => window.confirm('Al emitir la factura se le asigna número y ya no se puede modificar ni borrar. ¿Continuar?');

  const emitir = (f) => confirmarEmision()
    && hacer(f, () => facturacion('emitir', { id: f.id }), r => `Factura ${r.numero} emitida`);

  const guardar = async (record, id, conEmision) => {
    if (conEmision && !confirmarEmision()) throw new Error('La factura no se ha emitido');
    const f = await facturacion('guardar', { id, record });
    refresh();
    if (!conEmision) { toast.success('Borrador guardado'); return; }
    try {
      const r = await facturacion('emitir', { id: f.id });
      toast.success(`Factura ${r.numero} emitida`);
    } catch (e) {
      // El borrador ya existe: se cierra el formulario para no duplicarlo.
      toast.error(`Guardada como borrador, sin emitir. ${e.message}`, { duration: 9000 });
    }
    refresh();
  };

  const borrar = (f) => window.confirm('¿Eliminar este borrador?')
    && hacer(f, () => facturacion('eliminar', { id: f.id }), 'Borrador eliminado');

  const rectificar = async (f, motivo_tipo, motivo) => {
    const borrador = await facturacion('rectificar', { id: f.id, motivo_tipo, motivo, fecha: hoy() });
    refresh();
    setModal({ tipo: 'form', factura: borrador });
  };

  const guardarCobros = async (pagos) => {
    try {
      await facturacion('cobros', { id: modal.factura.id, pagos });
      toast.success('Cobros actualizados');
      refresh();
    } catch (e) {
      toast.error(e.message);
    }
  };

  const enviar = async (f, to) => {
    await facturacion('enviar', { id: f.id, to });
    toast.success(`Factura enviada a ${to}`);
    refresh();
  };

  const tarjetas = [
    { label: 'Facturado', valor: resumen.facturado, icon: TrendingUp, color: 'text-indigo-700', bg: 'bg-indigo-50' },
    { label: 'Cobrado', valor: resumen.cobrado, icon: Wallet, color: 'text-emerald-700', bg: 'bg-emerald-50' },
    { label: 'Pendiente de cobro', valor: resumen.pendiente, icon: Clock, color: 'text-amber-700', bg: 'bg-amber-50' },
    { label: 'Vencido', valor: resumen.vencido, icon: AlertTriangle, color: 'text-red-700', bg: 'bg-red-50' },
  ];

  return (
    <ErpLayout active="facturas">
      <div className="flex items-center justify-between gap-3 mb-5 flex-wrap">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 md:w-14 md:h-14 rounded-xl bg-emerald-100 flex items-center justify-center">
            <Receipt className="h-5 w-5 md:h-7 md:w-7 text-emerald-700" />
          </div>
          <div>
            <h1 className="text-xl md:text-3xl font-bold text-slate-800">Facturas de venta</h1>
            <p className="text-xs md:text-base text-slate-500">{resumen.count} emitidas · {facturas.filter(f => f.status === 'borrador').length} en borrador</p>
          </div>
        </div>
        <div className="flex gap-2">
          <Button variant="outline" disabled={!companyId} onClick={() => setModal({ tipo: 'ajustes' })}><Settings2 />Ajustes</Button>
          <Button className="bg-indigo-600 hover:bg-indigo-700 text-white" onClick={() => setModal({ tipo: 'form' })}><Plus />Nueva factura</Button>
        </div>
      </div>

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 mb-5">
        {tarjetas.map(({ label, valor, icon: Icon, color, bg }) => (
          <Card key={label} className="p-3 md:p-4 border-0 shadow-sm">
            <div className={`w-8 h-8 rounded-lg ${bg} flex items-center justify-center mb-1.5`}><Icon className={`h-4 w-4 ${color}`} /></div>
            <p className={`text-lg md:text-2xl font-bold ${color}`}>{euros(valor)}</p>
            <p className="text-xs md:text-sm text-slate-500">{label}</p>
          </Card>
        ))}
      </div>

      <div className="flex gap-3 mb-4 flex-wrap">
        <div className="relative flex-1 min-w-[200px]">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
          <Input value={search} onChange={e => setSearch(e.target.value)} placeholder="Buscar por número o cliente..." className="pl-9 md:h-11 bg-white" />
        </div>
        <FiltroPeriodo value={periodo} onChange={setPeriodo} registros={erp.facturas} />
        <Select value={filtro} onValueChange={setFiltro}>
          <SelectTrigger className="w-56 md:h-11 bg-white"><SelectValue /></SelectTrigger>
          <SelectContent>
            <SelectItem value="all">Todos los estados</SelectItem>
            {Object.entries(ESTADOS_COBRO).map(([k, v]) => <SelectItem key={k} value={k}>{v.label}</SelectItem>)}
          </SelectContent>
        </Select>
      </div>

      {isLoading ? (
        <div className="flex justify-center py-12"><Loader2 className="h-6 w-6 animate-spin text-slate-400" /></div>
      ) : visibles.length === 0 ? (
        <Card className="p-12 text-center border-0 shadow-sm">
          <Receipt className="h-12 w-12 text-slate-300 mx-auto mb-3" />
          <p className="text-slate-600">{erp.facturas.length ? 'Ninguna factura coincide con los filtros' : 'Todavía no hay facturas'}</p>
          {!erp.facturas.length && <p className="text-sm text-slate-500 mt-1">Antes de emitir la primera, revisa la serie y la numeración en Ajustes.</p>}
        </Card>
      ) : (
        <div className="grid grid-cols-1 xl:grid-cols-2 gap-3">
          {visibles.map(f => (
            <FacturaCard
              key={f.id}
              factura={f}
              ocupada={ocupada === f.id}
              onVer={abrir('ver')}
              onEmitir={emitir}
              onEdit={abrir('form')}
              onDelete={borrar}
              onPDF={() => hacer(f, () => descargarFacturaPDF(f.id))}
              onFacturae={abrir('facturae')}
              onCobro={abrir('cobros')}
              onEnviar={abrir('enviar')}
              onRectificar={abrir('rectificar')}
              onSituacion={(fac, situacion) => hacer(fac, () => facturacion('cobros', { id: fac.id, situacion }), 'Estado actualizado')}
            />
          ))}
        </div>
      )}

      {modal?.tipo === 'ver' && (
        <FacturaDetalle
          factura={modal.factura}
          onClose={cerrar}
          onEdit={abrir('form')}
          onCobro={abrir('cobros')}
          onFacturae={abrir('facturae')}
          onPDF={(f) => hacer(f, () => descargarFacturaPDF(f.id))}
        />
      )}
      {modal?.tipo === 'form' && (
        <FacturaForm
          key={modal.factura?.id || 'nueva'}
          registro={modal.factura}
          onClose={cerrar}
          clients={clients}
          articulos={erp.articulos}
          familias={erp.familias}
          onSave={guardar}
        />
      )}
      {modal?.tipo === 'rectificar' && <RectificarModal factura={modal.factura} onClose={cerrar} onConfirm={rectificar} />}
      {modal?.tipo === 'enviar' && <EnviarFacturaModal factura={modal.factura} onClose={cerrar} onEnviar={enviar} />}
      {modal?.tipo === 'facturae' && <FacturaeModal factura={modal.factura} onClose={cerrar} />}
      {modal?.tipo === 'ajustes' && <AjustesFacturacionModal companyId={companyId} onClose={cerrar} />}
      <RegistrarPagoModal
        open={modal?.tipo === 'cobros'}
        onClose={cerrar}
        titulo={modal?.factura?.numero}
        total={netoFactura(modal?.factura)}
        pagos={modal?.factura?.pagos}
        tipo="cobro"
        onSave={guardarCobros}
      />
    </ErpLayout>
  );
}