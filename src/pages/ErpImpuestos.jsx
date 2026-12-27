import React, { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Button } from '@/components/ui/button';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Download, Landmark, Loader2 } from 'lucide-react';
import ErpLayout from '@/components/erp/ErpLayout';
import ResumenIva from '@/components/impuestos/ResumenIva';
import TablaImpuestos from '@/components/impuestos/TablaImpuestos';
import { useErpData } from '@/hooks/useErpData';
import { REGIMENES, facturacion } from '@/lib/facturas';
import { exportarLibros } from '@/lib/impuestos-excel';
import { euros } from '@/lib/erp-config';

const fecha = (f) => f.split('-').reverse().join('/');
const IMPORTES = [
  { label: 'Base', num: true, valor: f => euros(f.base) },
  { label: 'IVA', num: true, valor: f => `${f.tipo} %` },
  { label: 'Cuota', num: true, valor: f => euros(f.cuota) },
  { label: 'Total', num: true, valor: f => euros(f.total) },
];
const EMITIDAS = [
  { label: 'Fecha', valor: f => fecha(f.fecha) },
  { label: 'Número', valor: f => <span className="font-medium whitespace-nowrap">{f.numero}</span> },
  { label: 'Cliente', valor: f => <>{f.nombre}<span className="block text-xs text-slate-500">{[f.nif, f.regimen !== 'general' && REGIMENES[f.regimen], f.rectifica && `Rectifica ${f.rectifica}`].filter(Boolean).join(' · ')}</span></> },
  ...IMPORTES,
];
const RECIBIDAS = [
  { label: 'Fecha', valor: f => fecha(f.fecha) },
  { label: 'Nº factura', valor: f => f.numero || '—' },
  { label: 'Proveedor', valor: f => <>{f.nombre || '—'}<span className="block text-xs text-slate-500">{[f.nif, f.origen, !f.deducible && 'IVA no deducible'].filter(Boolean).join(' · ')}</span>{f.falta && <span className="block text-xs text-red-700">Falta {f.falta}</span>}</> },
  ...IMPORTES,
];
const TERCEROS = [
  { label: 'Nombre', valor: f => <>{f.nombre}<span className="block text-xs text-slate-500">{f.nif || 'Sin NIF'}</span></> },
  ...[0, 1, 2, 3].map(i => ({ label: `${i + 1}T`, num: true, valor: f => euros(f.trimestres[i]) })),
  { label: 'Año', num: true, valor: f => <strong>{euros(f.total)}</strong> },
];

/** Libros de IVA, resumen trimestral y operaciones con terceros. */
export default function ErpImpuestos() {
  const { companyId } = useErpData();
  const ahora = new Date();
  const [ejercicio, setEjercicio] = useState(String(ahora.getFullYear()));
  const [trimestre, setTrimestre] = useState(String(Math.ceil((ahora.getMonth() + 1) / 3)));

  const { data, isLoading, error } = useQuery({
    queryKey: ['erp-data', 'libros', companyId, ejercicio, trimestre],
    queryFn: () => facturacion('libros', { company_id: companyId, ejercicio: Number(ejercicio), trimestre: Number(trimestre) }),
    enabled: !!companyId,
    retry: false,
  });

  const incompletas = data?.recibidas.filter(r => r.falta).length || 0;

  return (
    <ErpLayout active="impuestos">
      <div className="flex items-center justify-between gap-3 mb-5 flex-wrap">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 md:w-14 md:h-14 rounded-xl bg-amber-100 flex items-center justify-center">
            <Landmark className="h-5 w-5 md:h-7 md:w-7 text-amber-700" />
          </div>
          <div>
            <h1 className="text-xl md:text-3xl font-bold text-slate-800">Impuestos</h1>
            <p className="text-xs md:text-base text-slate-500">Libros de IVA y datos para tu gestoría</p>
          </div>
        </div>
        <div className="flex gap-2 flex-wrap">
          <Select value={ejercicio} onValueChange={setEjercicio}>
            <SelectTrigger aria-label="Año" className="w-24 bg-white"><SelectValue /></SelectTrigger>
            <SelectContent>{[0, 1, 2, 3, 4].map(i => { const a = String(ahora.getFullYear() - i); return <SelectItem key={a} value={a}>{a}</SelectItem>; })}</SelectContent>
          </Select>
          <Select value={trimestre} onValueChange={setTrimestre}>
            <SelectTrigger aria-label="Periodo" className="w-40 bg-white"><SelectValue /></SelectTrigger>
            <SelectContent>
              {[1, 2, 3, 4].map(t => <SelectItem key={t} value={String(t)}>{t}º trimestre</SelectItem>)}
              <SelectItem value="0">Todo el año</SelectItem>
            </SelectContent>
          </Select>
          <Button disabled={!data} onClick={() => exportarLibros(data, `${ejercicio}${trimestre === '0' ? '' : `_${trimestre}T`}`)} className="bg-indigo-600 hover:bg-indigo-700 text-white">
            <Download />Excel
          </Button>
        </div>
      </div>

      {error && <p role="alert" className="text-sm text-red-700 bg-red-50 rounded-lg px-3 py-2">{error.message}</p>}
      {isLoading && <div className="flex justify-center py-16"><Loader2 className="h-6 w-6 animate-spin text-slate-400" /></div>}
      {data && (
        <Tabs defaultValue="resumen">
          <TabsList className="mb-4 h-auto flex-wrap justify-start">
            <TabsTrigger value="resumen">Resumen</TabsTrigger>
            <TabsTrigger value="emitidas">Emitidas ({data.emitidas.length})</TabsTrigger>
            <TabsTrigger value="recibidas">Recibidas ({data.recibidas.length})</TabsTrigger>
            <TabsTrigger value="terceros">Terceros (347)</TabsTrigger>
          </TabsList>
          <TabsContent value="resumen"><ResumenIva resumen={data.resumen} /></TabsContent>
          <TabsContent value="emitidas"><TablaImpuestos columnas={EMITIDAS} filas={data.emitidas} vacio="No hay facturas emitidas en este periodo" /></TabsContent>
          <TabsContent value="recibidas" className="space-y-3">
            {incompletas > 0 && <p className="text-sm text-amber-800 bg-amber-50 rounded-lg px-3 py-2">A {incompletas} les faltan datos. Complétalas para poder deducir el IVA con seguridad.</p>}
            <TablaImpuestos columnas={RECIBIDAS} filas={data.recibidas} vacio="No hay compras ni gastos con factura en este periodo" />
          </TabsContent>
          <TabsContent value="terceros" className="space-y-4">
            <p className="text-sm text-slate-600">Clientes y proveedores que superan 3.005,06 € en {ejercicio}, IVA incluido.</p>
            <h2 className="font-semibold text-slate-700">Clientes</h2>
            <TablaImpuestos columnas={TERCEROS} filas={data.terceros.clientes} vacio="Ningún cliente supera el límite" />
            <h2 className="font-semibold text-slate-700">Proveedores</h2>
            <TablaImpuestos columnas={TERCEROS} filas={data.terceros.proveedores} vacio="Ningún proveedor supera el límite" />
          </TabsContent>
        </Tabs>
      )}
    </ErpLayout>
  );
}