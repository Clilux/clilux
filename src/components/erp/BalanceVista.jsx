import React from 'react';
import { Link } from 'react-router-dom';
import { addMonths, format } from 'date-fns';
import { Card } from '@/components/ui/card';
import { fechaCorta } from '@/components/erp/FichaDocumento';
import GraficoInforme from '@/components/informes/GraficoInforme';
import { euros } from '@/lib/erp-config';
import { seriePrevision } from '@/lib/informes';
import { hoy } from '@/lib/finanzas';
import { saldoHoy, vistaHasta } from '@/lib/tesoreria';

function Previstos({ titulo, lista, total, color, vacio }) {
  return (
    <Card className="p-4 border-0 shadow-sm">
      <div className="flex items-baseline justify-between gap-3 mb-2">
        <p className="font-semibold text-slate-700">{titulo}</p>
        <p className={`text-xl md:text-2xl font-bold ${color}`}>{euros(total)}</p>
      </div>
      {lista.length === 0 ? (
        <p className="text-sm text-slate-500 py-6 text-center">{vacio}</p>
      ) : (
        <div className="max-h-96 overflow-y-auto divide-y divide-slate-100">
          {lista.map((d, i) => (
            <div key={`${d.id}-${i}`} className="flex items-center justify-between gap-3 py-2">
              <div className="min-w-0">
                <p className="text-sm md:text-base text-slate-800 truncate">{d.nombre}</p>
                <p className={`text-sm ${d.fecha && d.fecha < hoy() ? 'text-red-700' : 'text-slate-500'}`}>
                  {!d.fecha ? 'Sin fecha prevista' : d.fecha < hoy() ? `Venció el ${fechaCorta(d.fecha)}` : `Previsto el ${fechaCorta(d.fecha)}`}
                </p>
              </div>
              <p className="font-medium text-slate-800 shrink-0">{euros(d.importe)}</p>
            </div>
          ))}
        </div>
      )}
    </Card>
  );
}

/** Resultado a uno o varios meses vista, según las fechas previstas de cobro y pago. */
export default function BalanceVista({ erp, companyId, meses }) {
  const hasta = format(addMonths(new Date(), meses), 'yyyy-MM-dd');
  const v = vistaHasta(erp, hasta);
  const banco = erp.bancos.find(b => b.company_id === companyId && b.cuentas?.length);
  const disponible = banco ? saldoHoy(banco, erp).disponible : null;
  const final = disponible === null ? null : disponible + v.resultado;

  return (
    <div className="space-y-5">
      <Card className={`p-4 md:p-5 border-0 shadow-sm flex flex-wrap justify-between gap-4 ${v.resultado >= 0 ? 'bg-emerald-50' : 'bg-red-50'}`}>
        <div>
          <p className="text-sm text-slate-600">Resultado previsto de hoy al {fechaCorta(hasta)}</p>
          <p className={`text-3xl md:text-4xl font-bold ${v.resultado >= 0 ? 'text-emerald-700' : 'text-red-700'}`}>{euros(v.resultado)}</p>
          <p className="text-sm text-slate-600 mt-1">Cobros previstos menos pagos previstos</p>
        </div>
        {final === null ? (
          <Link to="/ErpBanco" className="text-sm text-indigo-700 hover:underline self-end">Anota tu saldo del banco para sumarlo</Link>
        ) : (
          <div className="sm:text-right">
            <p className="text-sm text-slate-600">Quedaría en el banco</p>
            <p className={`text-2xl md:text-3xl font-bold ${final < 0 ? 'text-red-700' : 'text-slate-800'}`}>{euros(final)}</p>
            <p className="text-sm text-slate-600 mt-1">Hoy tienes {euros(disponible)}</p>
          </div>
        )}
      </Card>
      <GraficoInforme
        titulo="Cobros y pagos previstos" datos={seriePrevision(v)}
        entra={['cobrar', 'Por cobrar']} sale={['pagar', 'Por pagar']} linea={['acumulado', 'Resultado acumulado']}
      />
      <div className="grid md:grid-cols-2 gap-3">
        <Previstos titulo="Por cobrar" lista={v.cobros} total={v.cobrar} color="text-emerald-700" vacio="Sin cobros previstos en este plazo" />
        <Previstos titulo="Por pagar" lista={v.pagos} total={v.pagar} color="text-red-700" vacio="Sin pagos previstos en este plazo" />
      </div>
      <p className="text-sm text-slate-500">Incluye lo vencido y lo que no tiene fecha, porque sigue pendiente. Las facturas marcadas como impagadas no cuentan como cobro.</p>
    </div>
  );
}