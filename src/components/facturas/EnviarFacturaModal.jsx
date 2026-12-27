import React, { useState } from 'react';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Loader2, Send } from 'lucide-react';

/** Envía al cliente la factura emitida con el PDF adjunto. */
export default function EnviarFacturaModal({ factura, onClose, onEnviar }) {
  const [email, setEmail] = useState(factura.client_email || '');
  const [enviando, setEnviando] = useState(false);
  const [error, setError] = useState('');

  const enviar = async (e) => {
    e.preventDefault();
    setEnviando(true);
    setError('');
    try {
      await onEnviar(factura, email.trim());
      onClose();
    } catch (err) {
      setError(err.message);
      setEnviando(false);
    }
  };

  return (
    <Dialog open onOpenChange={onClose}>
      <DialogContent className="w-full max-w-[95vw] md:max-w-md">
        <DialogHeader>
          <DialogTitle>Enviar la {factura.numero}</DialogTitle>
          <DialogDescription>{factura.cliente_nombre} recibirá la factura en PDF.</DialogDescription>
        </DialogHeader>
        <form onSubmit={enviar} className="space-y-4">
          <div>
            <Label htmlFor="e-email">Email del cliente</Label>
            <Input id="e-email" type="email" required value={email} onChange={e => setEmail(e.target.value)} placeholder="cliente@email.com" className="mt-1" />
          </div>
          {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={onClose}>Cancelar</Button>
            <Button type="submit" disabled={enviando} className="bg-indigo-600 hover:bg-indigo-700 text-white">
              {enviando ? <Loader2 className="animate-spin" /> : <Send />}Enviar
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}