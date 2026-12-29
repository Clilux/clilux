import React from 'react';
import { useQuery } from '@tanstack/react-query';
import { Loader2 } from 'lucide-react';
import ErpLayout from '@/components/erp/ErpLayout';
import AjustesErpForm from '@/components/configuracion-erp/AjustesErpForm';
import { useErpData } from '@/hooks/useErpData';
import { facturacion } from '@/lib/facturas';

/** Configuración del ERP: numeración, impuestos, cuentas de cobro y pie de factura. */
export default function ErpConfiguracion() {
  const { companyId } = useErpData();
  const { data, error } = useQuery({
    queryKey: ['erp-ajustes', companyId],
    queryFn: () => facturacion('ajustes', { company_id: companyId }),
    enabled: !!companyId,
  });

  return (
    <ErpLayout active="configuracion">
      <h1 className="text-xl md:text-3xl font-bold text-slate-800 mb-5">Configuración del ERP</h1>
      {data ? (
        <AjustesErpForm key={companyId} ajustes={data} companyId={companyId} />
      ) : error ? (
        <p role="alert" className="text-red-700">{error.message}</p>
      ) : (
        <div className="flex justify-center py-16"><Loader2 className="h-6 w-6 animate-spin text-slate-400" /></div>
      )}
    </ErpLayout>
  );
}