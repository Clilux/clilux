import React from 'react';
import { Card } from '@/components/ui/card';
import { euros } from '@/lib/erp-config';

const Fila = ({ label, base, cuota, fuerte }) => (
  <div className={`grid grid-cols-[1fr_auto_auto] gap-x-4 py-2 text-sm md:text-base ${fuerte ? 'font-semibold text-slate-800 border-t border-slate-200' : 'text-slate-600'}`}>
    <span>{label}</span>
    <span className="w-24 md:w-32 text-right tabular-nums">{base !== undefined ? euros(base) : ''}</span>
    <span className="w-24 md:w-32 text-right tabular-nums">{cuota !== undefined ? euros(cuota) : ''}</span>
  </div>
);

/** IVA repercutido menos soportado: la base para preparar el modelo 303. */
export default function ResumenIva({ resumen: r }) {
  const pagar = r.resultado >= 0;
  return (
    <div className="grid lg:grid-cols-[2fr_1fr] gap-4 items-start">
      <Card className="p-4 md:p-6 border-0 shadow-sm">
        <div className="grid grid-cols-[1fr_auto_auto] gap-x-4 text-xs font-medium text-slate-500">
          <span />
          <span className="w-24 md:w-32 text-right">Base</span>
          <span className="w-24 md:w-32 text-right">IVA</span>
        </div>
        {r.por_tipo.map(t => <Fila key={t.tipo} label={`Ventas al ${t.tipo} %`} base={t.base} cuota={t.cuota} />)}
        {!!r.isp && <Fila label="Ventas con inversión del sujeto pasivo" base={r.isp} />}
        {!!r.exenta && <Fila label="Ventas exentas" base={r.exenta} />}
        <Fila label="IVA repercutido" cuota={r.repercutido} fuerte />
        <Fila label="Compras y gastos deducibles" base={r.base_soportada} cuota={r.soportado} />
        {r.otros.length > 0 && <p className="text-sm font-medium text-slate-700 mt-4">Otros impuestos (no van en el 303)</p>}
        {r.otros.map(o => (
          <React.Fragment key={o.impuesto}>
            <Fila label={`${o.impuesto} en ventas`} base={o.base_ventas} cuota={o.cuota_ventas} />
            <Fila label={`${o.impuesto} en compras y gastos`} base={o.base_compras} cuota={o.cuota_compras} />
          </React.Fragment>
        ))}
      </Card>
      <Card className={`p-5 border-0 shadow-sm ${pagar ? 'bg-amber-50' : 'bg-emerald-50'}`}>
        <p className="text-sm text-slate-600">{pagar ? 'IVA a ingresar (estimado)' : 'IVA a tu favor (estimado)'}</p>
        <p className={`text-3xl font-bold mt-1 ${pagar ? 'text-amber-800' : 'text-emerald-800'}`}>{euros(Math.abs(r.resultado))}</p>
        <p className="text-sm text-slate-600 mt-3">Es una estimación para preparar el modelo 303. Confírmala con tu gestoría antes de presentarlo.</p>
      </Card>
    </div>
  );
}