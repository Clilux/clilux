import React, { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { FileClock, Loader2, Plus, Repeat } from 'lucide-react';
import { toast } from 'sonner';
import ErpLayout from '@/components/erp/ErpLayout';
import PeriodicaCard from '@/components/facturas/PeriodicaCard';
import PeriodicaForm from '@/components/facturas/PeriodicaForm';
import { useErpData } from '@/hooks/useErpData';
import { facturacion } from '@/lib/facturas';
import { euros } from '@/lib/erp-config';

/** Cuotas que se facturan solas: contratos de mantenimiento, alquileres... */
export default function ErpPeriodicas() {
  const { erp, clients, companyId, empresa, refresh } = useErpData();
  const queryClient = useQueryClient();
  const [editando, setEditando] = useState(null); // {} = nueva
  const [ocupada, setOcupada] = useState('');

  const { data, isLoading, error } = useQuery({
    queryKey: ['erp-periodicas', companyId],
    queryFn: () => facturacion('periodicas', { company_id: companyId }),
    enabled: !!companyId,
  });
  const periodicas = data?.periodicas || [];
  const propuestas = data?.propuestas || [];
  const vencidas = periodicas.filter(p => p.activa && p.proxima_fecha <= data.hoy).length;

  const recargar = () => queryClient.invalidateQueries({ queryKey: ['erp-periodicas'] });
  const hacer = async (id, tarea, mensaje) => {
    setOcupada(id);
    try {
      const r = await tarea();
      toast.success(typeof mensaje === 'function' ? mensaje(r) : mensaje);
    } catch (e) {
      toast.error(e.message);
    } finally {
      setOcupada('');
      recargar();
    }
  };

  const guardar = async (record, id) => {
    await facturacion('periodica_guardar', { id, record });
    toast.success('Factura periódica guardada');
    recargar();
  };
  const borrar = (p) => window.confirm(`¿Eliminar la factura periódica de ${p.cliente_nombre}? Las facturas ya creadas se conservan.`)
    && hacer(p.id, () => facturacion('periodica_eliminar', { id: p.id }), 'Factura periódica eliminada');
  const generar = () => hacer('generar', () => facturacion('periodicas_generar', { company_id: companyId }), r => {
    refresh();
    return `${r.borradores} en borrador y ${r.emitidas} emitidas`;
  });

  return (
    <ErpLayout active="periodicas">
      <div className="flex items-center justify-between gap-3 mb-5 flex-wrap">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 md:w-14 md:h-14 rounded-xl bg-violet-100 flex items-center justify-center">
            <Repeat className="h-5 w-5 md:h-7 md:w-7 text-violet-700" />
          </div>
          <div>
            <h1 className="text-xl md:text-3xl font-bold text-slate-800">Facturas periódicas</h1>
            <p className="text-xs md:text-base text-slate-500">Cuotas que se preparan solas en su fecha</p>
          </div>
        </div>
        <div className="flex gap-2">
          {vencidas > 0 && (
            <Button variant="outline" disabled={!!ocupada} onClick={generar}>
              {ocupada === 'generar' ? <Loader2 className="animate-spin" /> : <FileClock />}Generar ahora ({vencidas})
            </Button>
          )}
          <Button className="bg-indigo-600 hover:bg-indigo-700 text-white" onClick={() => setEditando({})}><Plus />Nueva periódica</Button>
        </div>
      </div>

      {error && <p role="alert" className="text-sm text-red-700 bg-red-50 rounded-lg px-3 py-2 mb-4">{error.message}</p>}
      {isLoading && <div className="flex justify-center py-12"><Loader2 className="h-6 w-6 animate-spin text-slate-400" /></div>}

      {propuestas.length > 0 && (
        <Card className="p-4 mb-5 border-0 shadow-sm">
          <h2 className="font-semibold text-slate-800">Contratos de mantenimiento sin factura periódica</h2>
          {propuestas.map(c => (
            <div key={c.contrato_id} className="flex items-center justify-between gap-3 py-3 border-t border-slate-100 first-of-type:border-0">
              <div className="min-w-0">
                <p className="text-slate-800 truncate">{c.cliente_nombre}</p>
                <p className="text-sm text-slate-500">Contrato {c.contrato_numero} · {euros(c.lineas[0].precio_unitario)} + IVA, {c.frecuencia}</p>
              </div>
              <Button size="sm" variant="outline" onClick={() => setEditando(c)}><Repeat />Preparar</Button>
            </div>
          ))}
        </Card>
      )}

      {data && periodicas.length === 0 && (
        <Card className="p-10 text-center border-0 shadow-sm">
          <Repeat className="h-10 w-10 text-slate-300 mx-auto mb-3" />
          <p className="text-slate-600">Todavía no hay facturas periódicas</p>
        </Card>
      )}
      <div className="grid grid-cols-1 xl:grid-cols-2 gap-3">
        {periodicas.map(p => (
          <PeriodicaCard
            key={p.id}
            periodica={p}
            ocupada={!!ocupada}
            onEditar={() => setEditando(p)}
            onActivar={() => hacer(p.id, () => facturacion('periodica_activar', { id: p.id, activa: !p.activa }), p.activa ? 'En pausa' : 'Reanudada')}
            onBorrar={() => borrar(p)}
          />
        ))}
      </div>

      {editando && (
        <PeriodicaForm
          registro={editando}
          onClose={() => setEditando(null)}
          clients={clients}
          articulos={erp.articulos}
          familias={erp.familias}
          empresa={empresa}
          onSave={guardar}
        />
      )}
    </ErpLayout>
  );
}