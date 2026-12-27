import React, { useState } from 'react';
import { ChartColumn, Loader2 } from 'lucide-react';
import ErpLayout from '@/components/erp/ErpLayout';
import CabeceraInforme from '@/components/informes/CabeceraInforme';
import CifraInforme from '@/components/informes/CifraInforme';
import CuentaResultados from '@/components/informes/CuentaResultados';
import GraficoInforme from '@/components/informes/GraficoInforme';
import { useErpData } from '@/hooks/useErpData';
import { resultados, serieResultados, tramosDe } from '@/lib/informes';
import { anioActual, filtrarPeriodo, nombrePeriodo } from '@/lib/periodo';

/** Estado de resultados: lo que se gana, sin IVA y por fecha de factura. */
export default function ErpResultados() {
  const { erp, isLoading } = useErpData();
  const [periodo, setPeriodo] = useState({ anio: anioActual(), parte: 'anio' });

  const todos = [...erp.facturas, ...erp.compras, ...erp.gastos];
  const docs = [erp.facturas, erp.compras, erp.gastos].map(l => filtrarPeriodo(l, periodo));
  const r = resultados(...docs);

  return (
    <ErpLayout active="resultados">
      <CabeceraInforme
        icon={ChartColumn} titulo="Estado de resultados" descripcion="Lo que gana la empresa, sin IVA y según la fecha de cada factura"
        periodo={periodo} onPeriodo={setPeriodo} registros={todos}
      />
      {isLoading ? (
        <div className="flex justify-center py-16"><Loader2 className="h-6 w-6 animate-spin text-slate-400" /></div>
      ) : (
        <div className="space-y-5">
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            <CifraInforme label="Ingresos" valor={r.ingresos} />
            <CifraInforme label="Margen bruto" valor={r.margen} signo />
            <CifraInforme label="Gastos" valor={r.totalGastos} />
            <CifraInforme label="Resultado" valor={r.resultado} signo />
          </div>
          <GraficoInforme
            titulo={`Ingresos y costes · ${nombrePeriodo(periodo)}`}
            datos={serieResultados(tramosDe(periodo, todos), ...docs)}
            entra={['ingresos', 'Ingresos']} sale={['costes', 'Compras y gastos']} linea={['resultado', 'Resultado']}
          />
          <CuentaResultados r={r} periodo={nombrePeriodo(periodo)} />
          <p className="text-sm text-slate-500">
            Se calcula con las facturas y los gastos registrados. No incluye amortizaciones ni cambios de existencias: las inversiones cuentan enteras en su fecha. Si anotas como gasto el pago del IVA a Hacienda, también resta aquí.
          </p>
        </div>
      )}
    </ErpLayout>
  );
}