import React from 'react';
import { Input } from '@/components/ui/input';
import Campo from '@/components/facturas/Campo';

const CODIGOS = [
  ['oficina_contable', 'Oficina contable', true],
  ['organo_gestor', 'Órgano gestor', true],
  ['unidad_tramitadora', 'Unidad tramitadora', true],
  ['organo_proponente', 'Órgano proponente (opcional)', false],
];
const REFERENCIAS = [
  ['expediente', 'Nº de expediente'],
  ['contrato', 'Nº de contrato'],
  ['pedido', 'Nº de pedido'],
];
const DIRECCION = { direccion: 'Dirección', codigo_postal: 'Código postal', ciudad: 'Localidad', provincia: 'Provincia' };

function Grupo({ titulo, ayuda, children }) {
  return (
    <fieldset>
      <legend className="font-semibold text-slate-800">{titulo}</legend>
      {ayuda && <p className="text-sm text-slate-500 mt-0.5">{ayuda}</p>}
      <div className="grid sm:grid-cols-2 gap-3 mt-2">{children}</div>
    </fieldset>
  );
}

/** Datos que exige FACe. Las direcciones y el IBAN solo se piden si faltan en la factura. */
export default function FacturaeCampos({ datos, pide, onChange }) {
  const poner = (campo) => (e) => onChange({ ...datos, [campo]: e.target.value });

  const direccion = (parte, titulo) => pide[parte].length > 0 && (
    <Grupo titulo={titulo} ayuda="Faltan en la factura y son obligatorios.">
      {pide[parte].map(c => (
        <Campo key={c} id={`fe-${parte}-${c}`} label={DIRECCION[c]}>
          <Input
            id={`fe-${parte}-${c}`} required value={datos[parte][c]}
            {...(c === 'codigo_postal' ? { inputMode: 'numeric', pattern: '[0-9]{5}', maxLength: 5, title: '5 cifras' } : {})}
            onChange={e => onChange({ ...datos, [parte]: { ...datos[parte], [c]: e.target.value } })}
          />
        </Campo>
      ))}
    </Grupo>
  );

  return (
    <>
      <Grupo titulo="Códigos DIR3 de la administración" ayuda={<>Te los da el propio organismo o puedes buscarlos en el <a href="https://proveedores.face.gob.es/es/directorio/administraciones" target="_blank" rel="noreferrer" className="text-indigo-700 underline underline-offset-2">directorio de FACe</a>. Quedan guardados para las siguientes facturas de este cliente.</>}>
        {CODIGOS.map(([c, label, required]) => (
          <Campo key={c} id={`fe-${c}`} label={label}>
            <Input id={`fe-${c}`} required={required} value={datos[c]} onChange={poner(c)} placeholder="L01410917" className="uppercase placeholder:text-slate-400" />
          </Campo>
        ))}
      </Grupo>
      <Grupo titulo="Referencias (opcional)" ayuda="Rellénalas si el organismo te las pide.">
        {REFERENCIAS.map(([c, label]) => (
          <Campo key={c} id={`fe-${c}`} label={label}>
            <Input id={`fe-${c}`} maxLength={20} value={datos[c]} onChange={poner(c)} />
          </Campo>
        ))}
      </Grupo>
      {direccion('cliente', 'Dirección del cliente')}
      {direccion('emisor', 'Dirección de tu empresa')}
      {pide.iban && (
        <Grupo titulo="Cuenta de cobro">
          <Campo id="fe-iban" label="IBAN" className="sm:col-span-2" ayuda="La factura no lleva cuenta. Conviene indicarla para que te hagan la transferencia.">
            <Input id="fe-iban" value={datos.iban} onChange={poner('iban')} placeholder="ES00 0000 0000 0000 0000 0000" className="uppercase placeholder:text-slate-400" />
          </Campo>
        </Grupo>
      )}
    </>
  );
}