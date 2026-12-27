import React, { useEffect, useState } from 'react';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { FileCode2, Loader2 } from 'lucide-react';
import FacturaeCampos from '@/components/facturas/FacturaeCampos';
import FacturaePasos from '@/components/facturas/FacturaePasos';
import { descargarFacturae, facturacion } from '@/lib/facturas';

/** Pide los datos que exige FACe y descarga la factura en formato Facturae. */
export default function FacturaeModal({ factura, onClose }) {
  const [datos, setDatos] = useState(null);
  const [pide, setPide] = useState(null); // campos que faltan en la factura emitida
  const [generando, setGenerando] = useState(false);
  const [archivo, setArchivo] = useState('');
  const [error, setError] = useState('');

  useEffect(() => {
    facturacion('facturae_datos', { id: factura.id })
      .then(d => {
        setPide({ emisor: Object.keys(d.emisor), cliente: Object.keys(d.cliente), iban: d.iban !== undefined });
        setDatos(d);
      })
      .catch(e => setError(e.message));
  }, [factura.id]);

  const generar = async (e) => {
    e.preventDefault();
    setGenerando(true);
    setError('');
    try {
      setArchivo(await descargarFacturae(factura.id, datos));
    } catch (err) {
      setError(err.message);
    } finally {
      setGenerando(false);
    }
  };

  return (
    <Dialog open onOpenChange={onClose}>
      <DialogContent className="w-full max-w-[95vw] md:max-w-2xl max-h-[92vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Factura digital {factura.numero}</DialogTitle>
          <DialogDescription>
            {archivo ? `Se ha descargado ${archivo}` : `Archivo Facturae para presentar en FACe a ${factura.cliente_nombre}`}
          </DialogDescription>
        </DialogHeader>
        {archivo ? (
          <FacturaePasos onVolver={() => setArchivo('')} onClose={onClose} />
        ) : (
          <form onSubmit={generar} className="space-y-5">
            {datos && <FacturaeCampos datos={datos} pide={pide} onChange={setDatos} />}
            {!datos && !error && <div className="flex justify-center py-10"><Loader2 className="h-6 w-6 animate-spin text-slate-400" /></div>}
            {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
            <div className="flex justify-end gap-2">
              <Button type="button" variant="outline" onClick={onClose}>Cancelar</Button>
              <Button type="submit" disabled={!datos || generando} className="bg-indigo-600 hover:bg-indigo-700 text-white">
                {generando ? <Loader2 className="animate-spin" /> : <FileCode2 />}Crear factura digital
              </Button>
            </div>
          </form>
        )}
      </DialogContent>
    </Dialog>
  );
}