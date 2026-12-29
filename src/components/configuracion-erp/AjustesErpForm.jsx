import React, { useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { FileText, Loader2 } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
import NumeracionSeccion from '@/components/configuracion-erp/NumeracionSeccion';
import ImpuestosSeccion from '@/components/configuracion-erp/ImpuestosSeccion';
import CuentasSeccion from '@/components/configuracion-erp/CuentasSeccion';
import SeccionAjustes from '@/components/configuracion-erp/SeccionAjustes';
import { facturacion } from '@/lib/facturas';

const aFormulario = (a) => ({
  ...a,
  inicio_ejercicio: a.inicio_ejercicio || new Date().getFullYear(),
  inicio_numero: a.inicio_numero || '',
  cuentas: a.cuentas.map(c => ({ ...c, predeterminada: c.iban === a.iban })),
});

export default function AjustesErpForm({ ajustes, companyId }) {
  const queryClient = useQueryClient();
  const [form, setForm] = useState(() => aFormulario(ajustes));
  const [guardando, setGuardando] = useState(false);
  const [error, setError] = useState('');
  const poner = (campo, valor) => setForm(p => ({ ...p, [campo]: valor }));

  const guardar = async (e) => {
    e.preventDefault();
    setGuardando(true);
    setError('');
    try {
      const guardado = await facturacion('ajustes_guardar', { company_id: companyId, record: form });
      setForm(aFormulario(guardado));
      queryClient.setQueryData(['erp-ajustes', companyId], guardado);
      queryClient.invalidateQueries({ queryKey: ['erp-empresa'] });
      toast.success('Configuración guardada');
    } catch (err) {
      setError(err.message);
    } finally {
      setGuardando(false);
    }
  };

  return (
    <form onSubmit={guardar} className="space-y-4">
      <NumeracionSeccion form={form} poner={poner} />
      <div className="grid gap-4 xl:grid-cols-2 items-start">
        <CuentasSeccion cuentas={form.cuentas} onChange={v => poner('cuentas', v)} />
        <ImpuestosSeccion impuestos={form.impuestos} onChange={v => poner('impuestos', v)} />
      </div>
      <SeccionAjustes icon={FileText} titulo="Pie de la factura" descripcion="Texto que se imprime al pie de cada factura.">
        <Textarea aria-label="Pie de la factura" rows={2} value={form.pie} onChange={e => poner('pie', e.target.value)} placeholder="Datos del Registro Mercantil, condiciones..." />
      </SeccionAjustes>
      <div className="sticky bottom-0 flex flex-wrap items-center justify-end gap-3 rounded-xl border border-slate-200 bg-white p-3 shadow-sm">
        {error && <p role="alert" className="mr-auto text-sm text-red-700">{error}</p>}
        <Button type="submit" disabled={guardando} className="bg-indigo-600 hover:bg-indigo-700 text-white">
          {guardando && <Loader2 className="animate-spin" />}Guardar
        </Button>
      </div>
    </form>
  );
}