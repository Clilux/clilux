import React, { useState } from 'react';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Switch } from '@/components/ui/switch';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Loader2, Pencil, PiggyBank } from 'lucide-react';
import ErpLayout from '@/components/erp/ErpLayout';
import SaldoBancoModal from '@/components/erp/SaldoBancoModal';
import PrevisionMeses, { nombreMes } from '@/components/erp/PrevisionMeses';
import { fechaCorta } from '@/components/erp/FichaDocumento';
import { useErpData } from '@/hooks/useErpData';
import { euros } from '@/lib/erp-config';
import { HORIZONTES, finHorizonte, mediaGastos, prevision, saldoHoy } from '@/lib/tesoreria';

/** Dinero disponible en el banco y si alcanza para el plazo elegido. */
export default function ErpBanco() {
  const { erp, isLoading, companyId, effectiveName, saveDocumento } = useErpData();
  const [horizonte, setHorizonte] = useState('mes_sig');
  const [conHabituales, setConHabituales] = useState(true);
  const [editando, setEditando] = useState(false);

  const banco = erp.bancos.find(b => b.company_id === companyId);
  const hayCuentas = banco?.cuentas?.length > 0;
  const saldo = hayCuentas ? saldoHoy(banco, erp) : null;
  const fin = finHorizonte(horizonte);
  const p = hayCuentas ? prevision(erp, saldo.disponible, fin, conHabituales) : null;
  const media = mediaGastos(erp.gastos);

  const guardar = (record) => saveDocumento('banco', banco ? record : { ...record, company_id: companyId, created_by_name: effectiveName }, banco?.id);

  return (
    <ErpLayout active="banco">
      <div className="flex items-center justify-between gap-3 mb-5 flex-wrap">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 md:w-14 md:h-14 rounded-xl bg-teal-100 flex items-center justify-center">
            <PiggyBank className="h-5 w-5 md:h-7 md:w-7 text-teal-700" />
          </div>
          <div>
            <h1 className="text-xl md:text-3xl font-bold text-slate-800">Banco</h1>
            <p className="text-sm md:text-base text-slate-500">Dinero disponible y si alcanza para los próximos meses</p>
          </div>
        </div>
        {hayCuentas && <Button variant="outline" onClick={() => setEditando(true)}><Pencil />Actualizar saldo</Button>}
      </div>

      {isLoading ? (
        <div className="flex justify-center py-16"><Loader2 className="h-6 w-6 animate-spin text-slate-400" /></div>
      ) : !hayCuentas ? (
        <Card className="p-10 text-center border-0 shadow-sm">
          <PiggyBank className="h-12 w-12 text-slate-300 mx-auto mb-3" />
          <p className="text-slate-700">La app no está conectada a tu banco. Mira el saldo de tus cuentas y anótalo aquí.</p>
          <p className="text-slate-600 mt-1">Desde ese día, la app suma los cobros y resta los pagos que registres.</p>
          <Button disabled={!companyId} onClick={() => setEditando(true)} className="mt-4 bg-indigo-600 hover:bg-indigo-700 text-white">Anotar saldo</Button>
        </Card>
      ) : (
        <div className="space-y-5">
          <div className="grid lg:grid-cols-2 gap-3">
            <Card className="p-4 md:p-5 border-0 shadow-sm">
              <p className="text-sm text-slate-500">Disponible hoy</p>
              <p className={`text-3xl md:text-4xl font-bold ${saldo.disponible < 0 ? 'text-red-700' : 'text-slate-800'}`}>{euros(saldo.disponible)}</p>
              <div className="mt-3 space-y-1 text-sm">
                {banco.cuentas.map((c, i) => (
                  <div key={i} className="flex justify-between gap-3 text-slate-600"><span>{c.nombre}</span><span>{euros(c.saldo)}</span></div>
                ))}
                {saldo.cobrado !== 0 && <div className="flex justify-between gap-3 text-emerald-700"><span>Cobrado después</span><span>+{euros(saldo.cobrado)}</span></div>}
                {saldo.pagado !== 0 && <div className="flex justify-between gap-3 text-red-700"><span>Pagado después</span><span>−{euros(saldo.pagado)}</span></div>}
              </div>
              <p className="text-sm text-slate-500 mt-2">Saldo anotado a mano el {fechaCorta(banco.fecha)}. La app no está conectada a tu banco: actualízalo de vez en cuando para que cuadre.</p>
            </Card>

            <Card className={`p-4 md:p-5 border-0 shadow-sm ${p.enNegativo ? 'bg-red-50' : 'bg-emerald-50'}`}>
              <Select value={horizonte} onValueChange={setHorizonte}>
                <SelectTrigger aria-label="Plazo" className="w-56 bg-white"><SelectValue /></SelectTrigger>
                <SelectContent searchable={false}>
                  {Object.entries(HORIZONTES).map(([k, v]) => <SelectItem key={k} value={k}>{v}</SelectItem>)}
                </SelectContent>
              </Select>
              <p className="text-sm text-slate-600 mt-3">Quedarían el {fechaCorta(fin)}</p>
              <p className={`text-3xl md:text-4xl font-bold ${p.final < 0 ? 'text-red-700' : 'text-emerald-700'}`}>{euros(p.final)}</p>
              <p className={`mt-2 font-medium ${p.enNegativo ? 'text-red-700' : 'text-emerald-800'}`}>
                {p.enNegativo
                  ? `No alcanza: en ${nombreMes(p.enNegativo.mes).toLowerCase()} faltarían ${euros(-p.enNegativo.saldo)}`
                  : 'Alcanza para los pagos previstos'}
              </p>
            </Card>
          </div>

          <div className="grid sm:grid-cols-3 gap-3">
            <Card className="p-4 border-0 shadow-sm">
              <p className="text-sm text-slate-500">Cobros pendientes</p>
              <p className="text-xl md:text-2xl font-bold text-emerald-700">{euros(p.entradas)}</p>
              {p.vencido > 0 && <p className="text-sm text-amber-700">{euros(p.vencido)} ya están vencidos</p>}
            </Card>
            <Card className="p-4 border-0 shadow-sm">
              <p className="text-sm text-slate-500">Pagos pendientes</p>
              <p className="text-xl md:text-2xl font-bold text-slate-800">{euros(p.salidas)}</p>
            </Card>
            <Card className="p-4 border-0 shadow-sm">
              <div className="flex items-center justify-between gap-2">
                <p className="text-sm text-slate-500">Gastos habituales</p>
                <Switch aria-label="Contar los gastos habituales" checked={conHabituales} onCheckedChange={setConHabituales} />
              </div>
              <p className="text-xl md:text-2xl font-bold text-slate-800">{euros(p.habituales)}</p>
              <p className="text-sm text-slate-500">Media de {euros(media)} al mes</p>
            </Card>
          </div>

          <PrevisionMeses filas={p.filas} />
          <p className="text-sm text-slate-500">
            Se cuentan las facturas y los gastos ya registrados, según su vencimiento, y una estimación de los gastos habituales. No incluye ventas ni compras de material futuras, ni el IVA que toque pagar.
          </p>
        </div>
      )}

      {editando && <SaldoBancoModal banco={banco} onClose={() => setEditando(false)} onSave={guardar} />}
    </ErpLayout>
  );
}