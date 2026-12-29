import React, { useState } from 'react';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Loader2, Plus, Search, Wallet } from 'lucide-react';
import { toast } from 'sonner';
import ErpLayout from '@/components/erp/ErpLayout';
import GastoCard from '@/components/erp/GastoCard';
import GastoDetalle from '@/components/erp/GastoDetalle';
import GastoForm from '@/components/erp/GastoForm';
import RegistrarPagoModal from '@/components/erp/RegistrarPagoModal';
import FiltroPeriodo from '@/components/erp/FiltroPeriodo';
import { useErpData } from '@/hooks/useErpData';
import { SIN_PERIODO, filtrarPeriodo, hayPeriodo } from '@/lib/periodo';
import { euros } from '@/lib/erp-config';
import { GASTOS, estadoCompra, resumenCompras, sumaPagos } from '@/lib/finanzas';

/** Gastos de la empresa que no son material: nóminas, seguros, recibos, comidas... */
export default function ErpGastos() {
  const { erp, clients, empresa, isLoading, saveDocumento, deleteDocumento, effectiveName, myTechRecord } = useErpData();
  const [search, setSearch] = useState('');
  const [categoria, setCategoria] = useState('all');
  const [periodo, setPeriodo] = useState(SIN_PERIODO);
  const [editando, setEditando] = useState(null); // {} = nuevo
  const [pagando, setPagando] = useState(null);
  const [viendo, setViendo] = useState(null);

  const q = search.trim().toLowerCase();
  const lista = filtrarPeriodo(erp.gastos, periodo)
    .filter(g => categoria === 'all' || g.categoria === categoria)
    .filter(g => !q || `${g.concepto} ${g.proveedor_nombre || ''}`.toLowerCase().includes(q))
    .sort((a, b) => (b.fecha || '').localeCompare(a.fecha || ''));
  const resumen = resumenCompras(lista);

  const guardar = async (record) => {
    await saveDocumento('gasto', editando.id ? record : {
      ...record,
      company_id: myTechRecord?.company_id || clients[0]?.company_id || '',
      created_by_name: effectiveName,
    }, editando.id);
    toast.success('Gasto guardado');
  };

  const guardarPagos = async (pagos) => {
    try {
      await saveDocumento('gasto', {
        pagos,
        importe_pagado: sumaPagos(pagos),
        estado: estadoCompra({ total: pagando.total, pagos }),
      }, pagando.id);
      toast.success('Pagos actualizados');
    } catch (e) {
      toast.error(e.message || 'No se pudieron guardar los pagos');
    }
  };

  const borrar = async (g) => {
    if (!window.confirm(`¿Eliminar el gasto "${g.concepto}"?`)) return;
    try {
      await deleteDocumento('gasto', g.id);
      toast.success('Gasto eliminado');
    } catch (e) {
      toast.error(e.message || 'No se pudo eliminar');
    }
  };

  return (
    <ErpLayout active="gastos">
      <div className="flex items-center justify-between gap-3 mb-5">
        <div className="flex items-center gap-3 min-w-0">
          <div className="w-10 h-10 rounded-xl bg-indigo-100 flex items-center justify-center shrink-0">
            <Wallet className="h-5 w-5 text-indigo-700" />
          </div>
          <div>
            <h1 className="text-xl md:text-2xl font-bold text-slate-800">Gastos</h1>
            <p className="text-xs md:text-base text-slate-500">Nóminas, seguros, recibos, comidas, gasoil...</p>
          </div>
        </div>
        <Button onClick={() => setEditando({})} className="bg-indigo-600 hover:bg-indigo-700 text-white shrink-0">
          <Plus />Nuevo
        </Button>
      </div>

      <div className="flex gap-3 mb-4 flex-wrap">
        <div className="relative flex-1 min-w-[200px]">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
          <Input value={search} onChange={e => setSearch(e.target.value)} placeholder="Buscar por concepto o a quién se paga..." className="pl-9 md:h-11 bg-white" />
        </div>
        <FiltroPeriodo value={periodo} onChange={setPeriodo} registros={erp.gastos} />
        <Select value={categoria} onValueChange={setCategoria}>
          <SelectTrigger className="w-full sm:w-56 md:h-11 bg-white"><SelectValue /></SelectTrigger>
          <SelectContent>
            <SelectItem value="all">Todos los tipos</SelectItem>
            {Object.entries(GASTOS).map(([k, v]) => <SelectItem key={k} value={k}>{v.label}</SelectItem>)}
          </SelectContent>
        </Select>
      </div>

      <Card className="grid grid-cols-3 divide-x border-0 shadow-sm mb-4 py-3 text-center">
        {[['Total', resumen.total], ['Pagado', resumen.pagado], ['Pendiente', resumen.pendiente]].map(([label, valor]) => (
          <div key={label} className="px-2">
            <p className="text-xs md:text-sm text-slate-500">{label}</p>
            <p className="text-base md:text-xl font-bold text-slate-800">{euros(valor)}</p>
          </div>
        ))}
      </Card>

      {isLoading ? (
        <div className="flex justify-center py-12"><Loader2 className="h-6 w-6 animate-spin text-slate-400" /></div>
      ) : lista.length === 0 ? (
        <Card className="p-12 text-center border-0 shadow-sm">
          <Wallet className="h-12 w-12 text-slate-300 mx-auto mb-3" />
          <p className="text-slate-500">
            {q || categoria !== 'all' || hayPeriodo(periodo) ? 'Ningún gasto coincide con el filtro' : 'Todavía no hay gastos registrados'}
          </p>
        </Card>
      ) : (
        <div className="grid grid-cols-1 xl:grid-cols-2 gap-2">
          {lista.map(g => (
            <GastoCard key={g.id} gasto={g} onVer={() => setViendo(g)} onEditar={() => setEditando(g)} onPagos={() => setPagando(g)} onBorrar={() => borrar(g)} />
          ))}
        </div>
      )}

      {viendo && (
        <GastoDetalle
          gasto={viendo}
          onClose={() => setViendo(null)}
          onEditar={() => { setEditando(viendo); setViendo(null); }}
          onPagos={() => { setPagando(viendo); setViendo(null); }}
        />
      )}
      {editando && (
        <GastoForm gasto={editando.id ? editando : null} empresa={empresa} onClose={() => setEditando(null)} onSave={guardar} />
      )}
      {pagando && (
        <RegistrarPagoModal
          open
          tipo="pago"
          titulo={pagando.concepto}
          total={pagando.total}
          pagos={pagando.pagos}
          onClose={() => setPagando(null)}
          onSave={guardarPagos}
        />
      )}
    </ErpLayout>
  );
}