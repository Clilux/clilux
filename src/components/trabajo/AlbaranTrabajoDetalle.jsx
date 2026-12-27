import React from 'react';
import { Button } from '@/components/ui/button';
import { Download, Pencil } from 'lucide-react';
import FichaDocumento, { fechaCorta } from '@/components/erp/FichaDocumento';
import { lineasComunes } from '@/lib/documentos-erp';

const ESTADOS = { borrador: 'Borrador', enviado: 'Enviado', firmado: 'Firmado', convertido: 'Convertido' };

/** Interior de un albarán o de un parte de trabajo. */
export default function AlbaranTrabajoDetalle({ albaran: a, hideRates, onClose, onEdit }) {
  const parte = a.tipo_documento === 'parte';
  return (
    <FichaDocumento
      titulo={`${parte ? 'Parte de trabajo' : 'Albarán'} ${a.numero || ''}`}
      onClose={onClose}
      sinImportes={hideRates}
      datos={[
        ['Cliente', a.client_name],
        ['Fecha', fechaCorta(a.fecha)],
        ['Estado', ESTADOS[a.estado] || a.estado],
        ['Título', a.titulo],
        ['Técnico', a.tecnico_nombre],
        ['Obra', a.obra_nombre],
        ['Capítulo', a.capitulo],
        ['Generado desde', a.origen_numero],
        ['Firmado por', a.firmante_nombre && [a.firmante_nombre, a.fecha_firma && fechaCorta(a.fecha_firma)].filter(Boolean).join(' · ')],
      ]}
      lineas={lineasComunes(a, 'albaran')}
      totales={[
        ...(Number(a.descuento_total) > 0 ? [['Importe', a.base_imponible], ['Descuento', -a.descuento_total]] : []),
        ['Total', a.total],
      ]}
      textos={[['Notas', a.notas]]}
    >
      {a.firma_url && <img src={a.firma_url} alt="Firma del cliente" className="mr-auto max-h-24 rounded-lg border border-slate-200 bg-white p-2" />}
      {a.documento_url && !parte && (
        <Button variant="outline" asChild>
          <a href={a.documento_url} target="_blank" rel="noopener noreferrer"><Download />PDF</a>
        </Button>
      )}
      <Button onClick={() => onEdit(a)} className="bg-indigo-600 hover:bg-indigo-700 text-white"><Pencil />Editar</Button>
    </FichaDocumento>
  );
}