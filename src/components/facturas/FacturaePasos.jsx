import React from 'react';
import { Button } from '@/components/ui/button';

const Enlace = ({ href, children }) => (
  <a href={href} target="_blank" rel="noreferrer" className="text-indigo-700 font-medium underline underline-offset-2">{children}</a>
);

/** Qué hacer con el archivo descargado: firmarlo y subirlo a FACe. */
export default function FacturaePasos({ onVolver, onClose }) {
  return (
    <div className="space-y-5">
      <ol className="list-decimal pl-5 space-y-3 text-slate-700">
        <li>Abre el archivo con <Enlace href="https://firmaelectronica.gob.es/">AutoFirma</Enlace> y fírmalo con el certificado digital de tu empresa. Si te pide el formato, elige «Factura electrónica».</li>
        <li>Entra en <Enlace href="https://face.gob.es/">FACe</Enlace>, elige remitir factura y sube el archivo firmado.</li>
        <li>Guarda el número de registro que te da FACe para consultar el estado.</li>
      </ol>
      <p className="text-sm text-slate-600">Sin la firma, FACe rechaza el archivo.</p>
      <div className="flex justify-end gap-2">
        <Button variant="outline" onClick={onVolver}>Cambiar datos</Button>
        <Button onClick={onClose} className="bg-indigo-600 hover:bg-indigo-700 text-white">Entendido</Button>
      </div>
    </div>
  );
}