import React from 'react';
import { Button } from '@/components/ui/button';
import { Banknote, FileCode2, FileDown, Pencil } from 'lucide-react';
import FichaDocumento, { fechaCorta } from '@/components/erp/FichaDocumento';
import { ESTADOS_COBRO, estadoCobroFactura, saldoFactura } from '@/lib/finanzas';
import { euros } from '@/lib/erp-config';
import { REGIMENES, calcFactura } from '@/lib/facturas';

/** Interior de una factura de venta. */
export default function FacturaDetalle({ factura: f, onClose, onEdit, onPDF, onFacturae, onCobro }) {
  const borrador = f.status === 'borrador';
  const rectificativa = f.tipo === 'rectificativa';
  const regimen = f.regimen || 'general';
  const lineas = (f.lineas || []).map(l => ({ ...l, iva: regimen === 'general' ? (l.iva ?? f.iva ?? 21) : null }));
  const desglose = f.desglose_iva?.length ? f.desglose_iva : calcFactura(lineas, regimen).desglose;
  const saldo = saldoFactura(f);

  return (
    <FichaDocumento
      titulo={borrador ? 'Factura en borrador' : `${rectificativa ? 'Rectificativa' : 'Factura'} ${f.numero}`}
      onClose={onClose}
      datos={[
        ['Cliente', f.cliente_fiscal?.nombre || f.cliente_nombre],
        ['NIF', f.cliente_fiscal?.cif || f.cliente_fiscal?.nif],
        ['Estado', ESTADOS_COBRO[estadoCobroFactura(f)].label],
        ['Fecha', fechaCorta(f.fecha)],
        ['Vencimiento', !rectificativa && f.fecha_cobro && fechaCorta(f.fecha_cobro)],
        ['Forma de pago', f.forma_pago && f.forma_pago[0].toUpperCase() + f.forma_pago.slice(1)],
        ['Tipo de operación', regimen !== 'general' && REGIMENES[regimen]],
        ['Rectifica a', f.rectifica_numero],
        ['Generada desde', f.origen_numero],
        ['Pendiente de cobro', saldo > 0 && euros(saldo)],
        ['Enviada', f.enviada_en && `${f.enviada_a} · ${fechaCorta(f.enviada_en)}`],
      ]}
      lineas={lineas}
      totales={[
        ['Base imponible', f.subtotal],
        ...(regimen === 'general' ? desglose.map(d => [`${d.impuesto || 'IVA'} ${d.tipo} %`, d.cuota]) : []),
        ['Total', f.total],
      ]}
      pagos={borrador || rectificativa ? null : f.pagos || []}
      pagosTitulo="Cobros"
      textos={[
        ['Motivo de la rectificación', f.motivo_rectificacion],
        ['Exención', f.mencion_exencion],
        ['Observaciones', f.observaciones],
        ['Notas internas', f.notas],
      ]}
    >
      {borrador && <Button variant="outline" onClick={() => onEdit(f)}><Pencil />Editar</Button>}
      {!borrador && !rectificativa && <Button variant="outline" onClick={() => onCobro(f)}><Banknote />Cobros</Button>}
      {!borrador && <Button variant="outline" onClick={() => onFacturae(f)}><FileCode2 />Factura digital</Button>}
      <Button onClick={() => onPDF(f)} className="bg-indigo-600 hover:bg-indigo-700 text-white"><FileDown />Descargar PDF</Button>
    </FichaDocumento>
  );
}