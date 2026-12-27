import React, { useState } from 'react';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Loader2 } from 'lucide-react';

/** Pide el motivo y prepara el borrador de la rectificativa. */
export default function RectificarModal({ factura, onClose, onConfirm }) {
  const [tipo, setTipo] = useState('devolucion');
  const [motivo, setMotivo] = useState('');
  const [enviando, setEnviando] = useState(false);
  const [error, setError] = useState('');

  const confirmar = async (e) => {
    e.preventDefault();
    setEnviando(true);
    setError('');
    try {
      await onConfirm(factura, tipo, motivo);
    } catch (err) {
      setError(err.message);
      setEnviando(false);
    }
  };

  return (
    <Dialog open onOpenChange={onClose}>
      <DialogContent className="w-full max-w-[95vw] md:max-w-lg">
        <DialogHeader>
          <DialogTitle>Abonar o rectificar la {factura.numero}</DialogTitle>
          <DialogDescription>
            Se prepara una factura rectificativa en borrador con todas las líneas en negativo. Podrás quitar las que no quieras abonar antes de emitirla.
          </DialogDescription>
        </DialogHeader>
        <form onSubmit={confirmar} className="space-y-4">
          <div>
            <Label htmlFor="r-tipo">Causa</Label>
            <Select value={tipo} onValueChange={setTipo}>
              <SelectTrigger id="r-tipo" className="mt-1"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="devolucion">Devolución, descuento o anulación del trabajo</SelectItem>
                <SelectItem value="error">Error en los datos o en los importes</SelectItem>
              </SelectContent>
            </Select>
          </div>
          <div>
            <Label htmlFor="r-motivo">Motivo (sale en la factura)</Label>
            <Input id="r-motivo" required value={motivo} onChange={e => setMotivo(e.target.value)} placeholder="Ej: devolución de un equipo" className="mt-1" />
          </div>
          {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={onClose}>Cancelar</Button>
            <Button type="submit" disabled={enviando} className="bg-indigo-600 hover:bg-indigo-700 text-white">
              {enviando && <Loader2 className="animate-spin" />}Preparar rectificativa
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}