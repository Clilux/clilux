import React, { useState } from 'react';
import { ArrowLeftRight, Loader2 } from 'lucide-react';
import ErpLayout from '@/components/erp/ErpLayout';
import CabeceraInforme from '@/components/informes/CabeceraInforme';
import CifraInforme from '@/components/informes/CifraInforme';
import GraficoInforme from '@/components/informes/GraficoInforme';
import TablaCaja from '@/components/informes/TablaCaja';
import { useErpData } from '@/hooks/useErpData';
import { euros } from '@/lib/erp-config';
import { round2 } from '@/lib/finanzas';
import { movimientosCaja, serieCaja, tramosDe } from '@/lib/informes';
import { anioActual, nombrePeriodo } from '@/lib/periodo';

/** Flujo de caja: el dinero que ha entrado y salido de verdad, con IVA. */
export default function ErpFlujoCaja() {
  const { erp, isLoading } = useErpData();
  const [periodo, setPeriodo] = useState({ anio: anioActual(), parte: 'anio' });

  const { movimientos, sinFecha } = movimientosCaja(erp);
  const filas = serieCaja(tramosDe(periodo, movimientos), movimientos);
  const total = (campo) => round2(filas.reduce((s, f) => s + f[campo], 0));

  return (
    <ErpLayout active="caja">
      <CabeceraInforme
        icon={ArrowLeftRight} titulo="Flujo de caja" descripcion="El dinero que ha entrado y salido, según la fecha de cada cobro y pago"
        periodo={periodo} onPeriodo={setPeriodo} registros={movimientos}
      />
      {isLoading ? (
        <div className="flex justify-center py-16"><Loader2 className="h-6 w-6 animate-spin text-slate-400" /></div>
      ) : (
        <div className="space-y-5">
          <div className="grid sm:grid-cols-3 gap-3">
            <CifraInforme label="Ha entrado" valor={total('cobros')} />
            <CifraInforme label="Ha salido" valor={total('salidas')} />
            <CifraInforme label="Diferencia" valor={total('neto')} signo />
          </div>
          <GraficoInforme
            titulo={`Entradas y salidas · ${nombrePeriodo(periodo)}`} datos={filas}
            entra={['cobros', 'Entra']} sale={['salidas', 'Sale']} linea={['acumulado', 'Acumulado']}
          />
          {filas.length > 0 && <TablaCaja filas={filas} />}
          {(sinFecha.cobrado !== 0 || sinFecha.pagado !== 0) && (
            <p className="text-sm text-amber-800 bg-amber-50 rounded-lg p-3">
              Hay {euros(sinFecha.cobrado)} cobrados y {euros(sinFecha.pagado)} pagados sin fecha anotada, de todos los años, que no aparecen en este informe.
            </p>
          )}
          <p className="text-sm text-slate-500">Importes con IVA, incluido el efectivo. Solo cuenta los cobros y pagos anotados en sus facturas y gastos. El acumulado empieza en cero al inicio del periodo; no es el saldo del banco.</p>
        </div>
      )}
    </ErpLayout>
  );
}