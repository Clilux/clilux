import React, { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Loader2, Scale, TrendingUp, Wallet, Clock, AlertTriangle, Receipt, ArrowUpRight, ArrowDownRight } from 'lucide-react';
import ErpLayout from '@/components/erp/ErpLayout';
import BalanceVista from '@/components/erp/BalanceVista';
import FiltroPeriodo from '@/components/erp/FiltroPeriodo';
import GraficoInforme from '@/components/informes/GraficoInforme';
import { serieBalance, tramosDe } from '@/lib/informes';
import { useErpData } from '@/hooks/useErpData';
import { SIN_PERIODO, filtrarPeriodo, nombrePeriodo } from '@/lib/periodo';
import { euros } from '@/lib/erp-config';
import {
  gastoPorTipo, resumenCompras, resumenVentas,
  diasVencidaCompra, diasVencidaFactura, saldoCompra, saldoFactura,
} from '@/lib/finanzas';

const PERIODOS = [
  { id: 1, label: 'A 1 mes' },
  { id: 2, label: 'A 2 meses' },
  { id: 3, label: 'A 3 meses' },
  { id: 12, label: 'A 1 año' },
];

const fechaCorta = (f) => (f ? String(f).slice(0, 10).split('-').reverse().join('/') : '—');

function StatCard({ label, valor, icon: Icon, color, bg, nota }) {
  return (
    <Card className="p-3 md:p-4 border-0 shadow-sm">
      <div className={`w-8 h-8 rounded-lg ${bg} flex items-center justify-center mb-1.5`}>
        <Icon className={`h-4 w-4 ${color}`} />
      </div>
      <p className={`text-lg md:text-2xl font-bold ${color}`}>{euros(valor)}</p>
      <p className="text-[11px] md:text-sm text-slate-500">{label}</p>
      {nota && <p className="text-[11px] text-slate-400 mt-0.5">{nota}</p>}
    </Card>
  );
}

/** Balance de la empresa: facturado, cobrado y pendiente frente a compras y pagos. */
export default function ErpBalance() {
  const { erp, isLoading, companyId } = useErpData();
  // meses = previsión hacia delante; año, trimestre o mes = lo ya ocurrido.
  const [periodo, setPeriodo] = useState({ ...SIN_PERIODO, meses: 1 });

  const facturas = useMemo(() => filtrarPeriodo(erp.facturas, periodo), [erp.facturas, periodo]);
  const compras = useMemo(() => filtrarPeriodo(erp.compras, periodo), [erp.compras, periodo]);
  const listaGastos = useMemo(() => filtrarPeriodo(erp.gastos, periodo), [erp.gastos, periodo]);
  const todos = useMemo(() => [...erp.facturas, ...erp.compras, ...erp.gastos], [erp]);

  const ventas = resumenVentas(facturas);
  const materiales = resumenCompras(compras);
  const gastos = resumenCompras(listaGastos);
  const neto = Math.round((ventas.cobrado - materiales.pagado - gastos.pagado) * 100) / 100;

  const porTipo = gastoPorTipo(compras, listaGastos);
  const maxTipo = Math.max(...porTipo.map(t => t.total), 1);

  const facturasVencidas = (erp.facturas || []).filter(f => diasVencidaFactura(f) > 0).sort((a, b) => saldoFactura(b) - saldoFactura(a));
  const pagosVencidos = [...(erp.compras || []), ...(erp.gastos || [])].filter(c => diasVencidaCompra(c) > 0).sort((a, b) => saldoCompra(b) - saldoCompra(a));

  return (
    <ErpLayout active="balance">
      <div className="flex items-center justify-between gap-3 mb-5 flex-wrap">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 md:w-14 md:h-14 rounded-xl bg-teal-100 flex items-center justify-center">
            <Scale className="h-5 w-5 md:h-7 md:w-7 text-teal-700" />
          </div>
          <div>
            <h1 className="text-xl md:text-3xl font-bold text-slate-800">Balance</h1>
            <p className="text-xs md:text-base text-slate-400">{periodo.meses ? 'Previsión según las fechas de cobro y de pago' : 'Lo facturado y cobrado frente a las compras, los gastos y sus pagos'}</p>
          </div>
        </div>
        <div className="flex items-center gap-2 flex-wrap">
          <div className="flex items-center gap-1 bg-white rounded-xl p-1 shadow-sm">
            {PERIODOS.map(p => (
              <Button
                key={p.id}
                size="sm"
                variant={periodo.meses === p.id ? 'default' : 'ghost'}
                className={periodo.meses === p.id ? 'bg-indigo-600 hover:bg-indigo-700 text-white' : 'text-slate-600'}
                onClick={() => setPeriodo({ ...SIN_PERIODO, meses: p.id })}
              >
                {p.label}
              </Button>
            ))}
          </div>
          <FiltroPeriodo value={periodo} onChange={setPeriodo} registros={todos} />
        </div>
      </div>

      {isLoading ? (
        <div className="flex justify-center py-16"><Loader2 className="h-6 w-6 animate-spin text-slate-400" /></div>
      ) : periodo.meses ? (
        <BalanceVista erp={erp} companyId={companyId} meses={periodo.meses} />
      ) : (
        <div className="space-y-5">
          <Card className={`p-4 md:p-5 border-0 shadow-sm ${neto >= 0 ? 'bg-emerald-50' : 'bg-red-50'}`}>
            <div className="flex items-center justify-between gap-3 flex-wrap">
              <div className="flex items-center gap-3">
                <div className={`w-11 h-11 rounded-xl flex items-center justify-center ${neto >= 0 ? 'bg-emerald-100' : 'bg-red-100'}`}>
                  {neto >= 0 ? <ArrowUpRight className="h-5 w-5 text-emerald-700" /> : <ArrowDownRight className="h-5 w-5 text-red-700" />}
                </div>
                <div>
                  <p className="text-xs md:text-sm text-slate-500">Balance del periodo (cobrado − pagado)</p>
                  <p className={`text-2xl md:text-4xl font-bold ${neto >= 0 ? 'text-emerald-700' : 'text-red-700'}`}>{euros(neto)}</p>
                </div>
              </div>
              <div className="text-right text-xs md:text-sm text-slate-500">
                <p>{ventas.count} factura{ventas.count !== 1 ? 's' : ''} · {materiales.count} de proveedor · {gastos.count} gasto{gastos.count !== 1 ? 's' : ''}</p>
                <p className="text-slate-400">{nombrePeriodo(periodo)}</p>
              </div>
            </div>
          </Card>

          <GraficoInforme
            titulo={`Ventas y gastos · ${nombrePeriodo(periodo)}`}
            datos={serieBalance(tramosDe(periodo, todos), facturas, [...compras, ...listaGastos])}
            entra={['facturado', 'Facturado']} sale={['gastado', 'Compras y gastos']} linea={['neto', 'Cobrado − pagado']}
          />

          <div>
            <p className="text-sm font-semibold text-slate-600 mb-2">Ventas</p>
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
              <StatCard label="Facturado" valor={ventas.facturado} icon={TrendingUp} color="text-indigo-700" bg="bg-indigo-50" />
              <StatCard label="Cobrado" valor={ventas.cobrado} icon={Wallet} color="text-emerald-700" bg="bg-emerald-50" />
              <StatCard label="Pendiente de cobro" valor={ventas.pendiente} icon={Clock} color="text-amber-700" bg="bg-amber-50" />
              <StatCard label="Vencido sin cobrar" valor={ventas.vencido} icon={AlertTriangle} color="text-red-700" bg="bg-red-50" />
            </div>
          </div>

          {[['Facturas proveedor (materiales)', materiales], ['Gastos', gastos]].map(([titulo, r]) => (
            <div key={titulo}>
              <p className="text-sm font-semibold text-slate-600 mb-2">{titulo}</p>
              <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
                <StatCard label="Total" valor={r.total} icon={Receipt} color="text-slate-700" bg="bg-slate-100" />
                <StatCard label="Pagado" valor={r.pagado} icon={Wallet} color="text-emerald-700" bg="bg-emerald-50" />
                <StatCard label="Pendiente de pago" valor={r.pendiente} icon={Clock} color="text-amber-700" bg="bg-amber-50" />
                <StatCard label="Vencido sin pagar" valor={r.vencido} icon={AlertTriangle} color="text-red-700" bg="bg-red-50" />
              </div>
            </div>
          ))}

          <div className="grid lg:grid-cols-2 gap-3">
            <Card className="p-4 border-0 shadow-sm">
              <p className="text-sm font-semibold text-slate-700 mb-3">Gasto por tipo</p>
              {porTipo.length === 0 ? (
                <p className="text-sm text-slate-400 py-6 text-center">Sin compras ni gastos en el periodo</p>
              ) : (
                <div className="space-y-2.5">
                  {porTipo.map(t => (
                    <div key={t.tipo}>
                      <div className="flex items-center justify-between text-xs md:text-sm mb-1">
                        <span className="text-slate-600">{t.label} <span className="text-slate-400">· {t.count}</span></span>
                        <span className="font-medium text-slate-800">{euros(t.total)}</span>
                      </div>
                      <div className="h-2 rounded-full bg-slate-100 overflow-hidden">
                        <div className="h-full bg-teal-500" style={{ width: `${Math.round((t.total / maxTipo) * 100)}%` }} />
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </Card>

            <Card className="p-4 border-0 shadow-sm">
              <div className="flex items-center justify-between mb-3">
                <p className="text-sm font-semibold text-slate-700">Cobros vencidos</p>
                <Link to="/ErpFacturas" className="text-xs text-indigo-600 hover:underline">Ver facturas</Link>
              </div>
              {facturasVencidas.length === 0 ? (
                <p className="text-sm text-emerald-600 py-6 text-center">Todo cobrado al día</p>
              ) : (
                <div className="space-y-2">
                  {facturasVencidas.slice(0, 6).map(f => (
                    <div key={f.id} className="flex items-center justify-between gap-2 rounded-lg bg-red-50 px-3 py-2">
                      <div className="min-w-0">
                        <p className="text-sm font-medium text-slate-800 truncate">{f.numero} · {f.cliente_nombre || 'Sin cliente'}</p>
                        <p className="text-[11px] text-red-600">Venció el {fechaCorta(f.fecha_cobro)} · hace {diasVencidaFactura(f)} d</p>
                      </div>
                      <Badge className="bg-red-600 text-white border-0 shrink-0">{euros(saldoFactura(f))}</Badge>
                    </div>
                  ))}
                </div>
              )}
            </Card>
          </div>

          <Card className="p-4 border-0 shadow-sm">
            <div className="flex items-center justify-between mb-3">
              <p className="text-sm font-semibold text-slate-700">Pagos vencidos</p>
              <div className="flex gap-3">
                <Link to="/ErpCompras" className="text-xs text-indigo-600 hover:underline">Ver facturas proveedor</Link>
                <Link to="/ErpGastos" className="text-xs text-indigo-600 hover:underline">Ver gastos</Link>
              </div>
            </div>
            {pagosVencidos.length === 0 ? (
              <p className="text-sm text-emerald-600 py-4 text-center">Sin pagos pendientes vencidos</p>
            ) : (
              <div className="grid md:grid-cols-2 gap-2">
                {pagosVencidos.slice(0, 8).map(c => (
                  <div key={c.id} className="flex items-center justify-between gap-2 rounded-lg bg-amber-50 px-3 py-2">
                    <div className="min-w-0">
                      <p className="text-sm font-medium text-slate-800 truncate">{[c.numero || c.concepto, c.proveedor_nombre].filter(Boolean).join(' · ')}</p>
                      <p className="text-[11px] text-amber-700">Pago previsto {fechaCorta(c.fecha_pago)} · hace {diasVencidaCompra(c)} d</p>
                    </div>
                    <Badge className="bg-amber-600 text-white border-0 shrink-0">{euros(saldoCompra(c))}</Badge>
                  </div>
                ))}
              </div>
            )}
          </Card>
        </div>
      )}
    </ErpLayout>
  );
}