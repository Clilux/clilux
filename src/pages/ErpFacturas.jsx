import React, { useState } from 'react';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Plus, Search, Loader2, Receipt, AlertTriangle, TrendingUp, Wallet, Clock } from 'lucide-react';
import { toast } from 'sonner';
import ErpLayout from '@/components/erp/ErpLayout';
import FacturaCard from '@/components/facturas/FacturaCard';
import FacturaForm from '@/components/facturas/FacturaForm';
import RegistrarPagoModal from '@/components/erp/RegistrarPagoModal';
import { useErpData } from '@/hooks/useErpData';
import { ESTADOS_COBRO, estadoCobroFactura, pagadoDe, resumenVentas } from '@/lib/finanzas';
import { euros, siguienteNumero } from '@/lib/erp-config';

/** Facturas de venta: emisión, cobros y vencimientos. */
export default function ErpFacturas() {
  const { erp, clients, isLoading, saveDocumento, deleteDocumento, myTechRecord } = useErpData();
  const [search, setSearch] = useState('');
  const [filtro, setFiltro] = useState('all');
  const [showForm, setShowForm] = useState(false);
  const [editando, setEditando] = useState(null);
  const [cobrando, setCobrando] = useState(null);

  const facturas = erp.facturas || [];
  const resumen = resumenVentas(facturas);
  const companyId = myTechRecord?.company_id || clients[0]?.company_id || '';

  const filtered = facturas
    .filter(f => {
      const q = search.toLowerCase();
      const match = !q || (f.numero || '').toLowerCase().includes(q) || (f.cliente_nombre || '').toLowerCase().includes(q);
      return match && (filtro === 'all' || estadoCobroFactura(f) === filtro);
    })
    .sort((a, b) => (b.fecha || '').localeCompare(a.fecha || ''));

  const abrirNueva = () => { setEditando(null); setShowForm(true); };

  const guardar = async (record, id) => {
    try {
      await saveDocumento('factura', id ? record : { ...record, company_id: companyId }, id);
      toast.success(id ? 'Factura actualizada' : `Factura ${record.numero} creada`);
    } catch (e) {
      toast.error(e.message || 'No se pudo guardar la factura');
    }
  };

  const borrar = async (f) => {
    if (!window.confirm(`¿Eliminar la factura ${f.numero}?`)) return;
    try {
      await deleteDocumento('factura', f.id);
      toast.success('Factura eliminada');
    } catch (e) {
      toast.error(e.message || 'No se pudo eliminar');
    }
  };

  const guardarCobros = async (pagos) => {
    if (!cobrando) return;
    const cobrado = pagadoDe({ pagos });
    const total = Number(cobrando.total) || 0;
    const estado_cobro = cobrado >= total && total > 0
      ? 'cobrada'
      : cobrando.estado_cobro === 'aplazado' || cobrando.estado_cobro === 'impagada'
      ? cobrando.estado_cobro
      : cobrado > 0 ? 'parcial' : 'pendiente';
    try {
      await saveDocumento('factura', {
        pagos,
        importe_cobrado: cobrado,
        estado_cobro,
        status: estado_cobro === 'cobrada' ? 'pagada' : 'emitida',
      }, cobrando.id);
      setCobrando(null);
      toast.success('Cobros actualizados');
    } catch (e) {
      toast.error(e.message || 'No se pudieron guardar los cobros');
    }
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
            <p className="text-xs md:text-base text-slate-400">{facturas.length} emitidas · cobros y vencimientos</p>
          </div>
        </div>
        <Button className="bg-indigo-600 hover:bg-indigo-700 text-white" onClick={abrirNueva}>
          <Plus className="h-4 w-4 mr-1" />Nueva factura
        </Button>
      </div>

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 mb-5">
        {tarjetas.map(({ label, valor, icon: Icon, color, bg }) => (
          <Card key={label} className="p-3 md:p-4 border-0 shadow-sm">
            <div className={`w-8 h-8 rounded-lg ${bg} flex items-center justify-center mb-1.5`}>
              <Icon className={`h-4 w-4 ${color}`} />
            </div>
            <p className={`text-lg md:text-2xl font-bold ${color}`}>{euros(valor)}</p>
            <p className="text-[11px] md:text-sm text-slate-500">{label}</p>
          </Card>
        ))}
      </div>

      <div className="flex gap-3 mb-4 flex-wrap">
        <div className="relative flex-1 min-w-[200px]">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
          <Input value={search} onChange={e => setSearch(e.target.value)} placeholder="Buscar por número o cliente..." className="pl-9 bg-white" />
        </div>
        <Select value={filtro} onValueChange={setFiltro}>
          <SelectTrigger className="w-56 bg-white"><SelectValue placeholder="Estado" /></SelectTrigger>
          <SelectContent>
            <SelectItem value="all">Todos los estados</SelectItem>
            {Object.entries(ESTADOS_COBRO).map(([k, v]) => <SelectItem key={k} value={k}>{v.label}</SelectItem>)}
          </SelectContent>
        </Select>
      </div>

      {isLoading ? (
        <div className="flex justify-center py-12"><Loader2 className="h-6 w-6 animate-spin text-slate-400" /></div>
      ) : filtered.length === 0 ? (
        <Card className="p-12 text-center border-0 shadow-sm">
          <Receipt className="h-12 w-12 text-slate-300 mx-auto mb-3" />
          <p className="text-slate-500">No hay facturas que mostrar</p>
          <Button onClick={abrirNueva} className="mt-4 bg-indigo-600 hover:bg-indigo-700 text-white">
            <Plus className="h-4 w-4 mr-2" />Crear la primera
          </Button>
        </Card>
      ) : (
        <div className="grid grid-cols-1 xl:grid-cols-2 gap-2">
          {filtered.map(f => (
            <FacturaCard
              key={f.id}
              factura={f}
              onCobro={setCobrando}
              onEdit={(fac) => { setEditando(fac); setShowForm(true); }}
              onDelete={borrar}
            />
          ))}
        </div>
      )}

      <FacturaForm
        open={showForm}
        onClose={() => setShowForm(false)}
        registro={editando}
        numero={siguienteNumero('FRA', facturas)}
        clients={clients}
        articulos={erp.articulos}
        familias={erp.familias}
        onSave={guardar}
      />

      <RegistrarPagoModal
        open={!!cobrando}
        onClose={() => setCobrando(null)}
        titulo={cobrando?.numero}
        total={cobrando?.total || 0}
        pagos={cobrando?.pagos}
        tipo="cobro"
        onSave={guardarCobros}
      />
    </ErpLayout>
  );
}