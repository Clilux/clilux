import React from 'react';
import { Button } from '@/components/ui/button';
import { Banknote, Pencil } from 'lucide-react';
import FichaDocumento, { fechaCorta } from '@/components/erp/FichaDocumento';
import { GASTOS, estadoCompra, round2, saldoCompra } from '@/lib/finanzas';
import { ESTADOS, euros } from '@/lib/erp-config';

/** Interior de un gasto. */
export default function GastoDetalle({ gasto: g, onClose, onEditar, onPagos }) {
  const saldo = saldoCompra(g);
  const base = g.subtotal ?? round2(g.total / (1 + (Number(g.iva) || 0) / 100));
  return (
    <FichaDocumento
      titulo={g.concepto}
      onClose={onClose}
      datos={[
        ['Tipo', (GASTOS[g.categoria] || GASTOS.otros).label],
        ['Se paga a', g.proveedor_nombre],
        ['NIF', g.proveedor_cif],
        ['Nº de factura', g.num_factura],
        ['Fecha', fechaCorta(g.fecha)],
        ['Fecha de pago', g.fecha_pago && fechaCorta(g.fecha_pago)],
        ['Estado', ESTADOS.gasto[estadoCompra(g)].label],
        ['Pendiente de pago', saldo > 0 && euros(saldo)],
      ]}
      totales={[['Base', base], [`${g.impuesto || 'IVA'} ${Number(g.iva) || 0} %`, round2(g.total - base)], ['Total', g.total]]}
      pagos={g.pagos || []}
      textos={[['Notas', g.notas]]}
    >
      <Button variant="outline" onClick={onPagos}><Banknote />Pagos</Button>
      <Button onClick={onEditar} className="bg-indigo-600 hover:bg-indigo-700 text-white"><Pencil />Editar</Button>
    </FichaDocumento>
  );
}