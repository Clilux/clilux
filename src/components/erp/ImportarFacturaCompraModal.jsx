import React, { useState } from 'react';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Upload, Loader2, Sparkles, FileText, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import { base44 } from '@/api/base44Client';
import { getSessionToken } from '@/lib/passwordHash';
import { subirFotoObra } from '@/lib/obra-uploads';
import { GASTOS } from '@/lib/finanzas';
import { calcTotales, euros } from '@/lib/erp-config';

const hoy = () => new Date().toISOString().slice(0, 10);
const norm = (s) => (s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim();

/**
 * Adjunta la factura real del proveedor, la lee con IA y crea la compra con
 * los productos y precios del documento.
 */
export default function ImportarFacturaCompraModal({ open, onClose, proveedores = [], isSessionTech, effectiveEmail, onCreated }) {
  const [file, setFile] = useState(null);
  const [leyendo, setLeyendo] = useState(false);
  const [datos, setDatos] = useState(null);
  const [facturaUrl, setFacturaUrl] = useState('');
  const [guardando, setGuardando] = useState(false);

  const cerrar = () => {
    setFile(null); setDatos(null); setFacturaUrl(''); setLeyendo(false);
    onClose();
  };

  const leer = async () => {
    if (!file) return;
    setLeyendo(true);
    try {
      const url = await subirFotoObra(file, { isSessionTech, effectiveEmail });
      setFacturaUrl(url);
      const res = await base44.functions.invoke('leerFacturaCompra', {
        technician_email: effectiveEmail,
        session_token: isSessionTech ? getSessionToken() : undefined,
        file_url: url,
      });
      if (res.data?.error) throw new Error(res.data.error);
      const d = res.data?.data || {};
      const lineas = (d.lineas || []).map(l => ({
        concepto: l.concepto || '',
        unidad: l.unidad || 'ud',
        cantidad: Number(l.cantidad) || 1,
        precio_unitario: Number(l.precio_unitario) || 0,
        descuento: Number(l.descuento) || 0,
      }));
      setDatos({
        proveedor: d.proveedor || '',
        cif: d.cif || '',
        num_factura: d.num_factura || '',
        fecha: (d.fecha || '').slice(0, 10) || hoy(),
        fecha_pago: (d.fecha_pago || '').slice(0, 10) || '',
        iva: Number(d.iva) || 21,
        gasto_tipo: d.gasto_tipo || 'productos',
        lineas: lineas.length ? lineas : [{ concepto: 'Según factura', unidad: 'ud', cantidad: 1, precio_unitario: Number(d.total) || 0, descuento: 0 }],
      });
    } catch (e) {
      toast.error(e.message || 'No se pudo leer la factura');
    } finally {
      setLeyendo(false);
    }
  };

  const proveedorMatch = datos
    ? proveedores.find(p => norm(p.nombre) && norm(p.nombre) === norm(datos.proveedor)) || null
    : null;

  const totales = datos ? calcTotales(datos.lineas, datos.iva) : { subtotal: 0, total: 0 };

  const cambiarLinea = (i, campo, valor) => {
    setDatos(p => {
      const lineas = p.lineas.map((l, idx) => idx === i ? { ...l, [campo]: valor } : l);
      return { ...p, lineas };
    });
  };

  const crear = async () => {
    if (!datos) return;
    setGuardando(true);
    try {
      await onCreated({
        num_factura: datos.num_factura,
        proveedor_id: proveedorMatch?.id || '',
        proveedor_nombre: datos.proveedor,
        fecha: datos.fecha,
        fecha_pago: datos.fecha_pago || null,
        gasto_tipo: datos.gasto_tipo,
        factura_url: facturaUrl,
        factura_nombre: file?.name || '',
        lineas: datos.lineas.map(l => ({
          ...l,
          cantidad: Number(l.cantidad) || 0,
          precio_unitario: Number(l.precio_unitario) || 0,
          descuento: Number(l.descuento) || 0,
          total: Math.round((Number(l.cantidad) || 0) * (Number(l.precio_unitario) || 0) * (1 - (Number(l.descuento) || 0) / 100) * 100) / 100,
        })),
        subtotal: totales.subtotal,
        iva: Number(datos.iva) || 0,
        total: totales.total,
        estado: 'pendiente',
        pagos: [],
        importe_pagado: 0,
      });
      toast.success('Compra creada desde la factura');
      cerrar();
    } catch (e) {
      toast.error(e.message || 'No se pudo crear la compra');
    } finally {
      setGuardando(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={cerrar}>
      <DialogContent className="flex h-[92vh] max-h-[92vh] w-[97vw] max-w-[1200px] flex-col gap-0 overflow-hidden p-0">
        <DialogHeader className="shrink-0 border-b border-slate-200 px-6 py-4 pr-14">
          <DialogTitle className="text-xl flex items-center gap-2">
            <Sparkles className="h-5 w-5 text-indigo-600" />Importar factura de proveedor
          </DialogTitle>
        </DialogHeader>

        <div className="flex-1 space-y-4 overflow-y-auto px-6 py-5">
          {!datos && (
            <div className="rounded-xl border-2 border-dashed border-slate-200 p-6 text-center">
              <Upload className="h-8 w-8 text-slate-300 mx-auto mb-2" />
              <p className="text-sm text-slate-600 mb-1">Adjunta la factura en PDF o foto</p>
              <p className="text-xs text-slate-400 mb-3">La app leerá las líneas, los precios y el IVA del documento</p>
              <input
                type="file"
                accept="application/pdf,image/*"
                onChange={e => setFile(e.target.files?.[0] || null)}
                className="block mx-auto text-sm text-slate-600 file:mr-3 file:rounded-lg file:border-0 file:bg-indigo-50 file:px-4 file:py-2 file:text-sm file:font-medium file:text-indigo-700"
              />
              {file && <p className="mt-2 text-xs text-slate-500 flex items-center justify-center gap-1"><FileText className="h-3.5 w-3.5" />{file.name}</p>}
            </div>
          )}

          {datos && (
            <>
              <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3">
                <div className="sm:col-span-2">
                  <Label>Proveedor</Label>
                  <Input value={datos.proveedor} onChange={e => setDatos(p => ({ ...p, proveedor: e.target.value }))} className="mt-1" />
                  <p className="text-[11px] mt-1 text-slate-400">
                    {proveedorMatch ? `Coincide con la ficha "${proveedorMatch.nombre}"` : 'Sin ficha de proveedor: se guardará el nombre en la compra'}
                  </p>
                </div>
                <div>
                  <Label>Nº factura</Label>
                  <Input value={datos.num_factura} onChange={e => setDatos(p => ({ ...p, num_factura: e.target.value }))} className="mt-1" />
                </div>
                <div>
                  <Label>Fecha</Label>
                  <Input type="date" value={datos.fecha} onChange={e => setDatos(p => ({ ...p, fecha: e.target.value }))} className="mt-1" />
                </div>
                <div>
                  <Label>Fecha de pago</Label>
                  <Input type="date" value={datos.fecha_pago || ''} onChange={e => setDatos(p => ({ ...p, fecha_pago: e.target.value }))} className="mt-1" />
                </div>
                <div>
                  <Label>Tipo de gasto</Label>
                  <Select value={datos.gasto_tipo} onValueChange={v => setDatos(p => ({ ...p, gasto_tipo: v }))}>
                    <SelectTrigger className="mt-1"><SelectValue /></SelectTrigger>
                    <SelectContent>
                      {Object.entries(GASTOS).map(([k, v]) => <SelectItem key={k} value={k}>{v.label}</SelectItem>)}
                    </SelectContent>
                  </Select>
                </div>
                <div>
                  <Label>IVA (%)</Label>
                  <Input type="number" min="0" step="0.5" value={datos.iva} onChange={e => setDatos(p => ({ ...p, iva: e.target.value }))} className="mt-1" />
                </div>
                <div className="flex items-end">
                  <div className="rounded-lg bg-indigo-50 px-3 py-2 w-full">
                    <p className="text-[11px] text-indigo-700">Total</p>
                    <p className="font-bold text-indigo-800">{euros(totales.total)}</p>
                  </div>
                </div>
              </div>

              <div className="rounded-xl border border-slate-200 overflow-hidden">
                <div className="hidden md:grid grid-cols-12 gap-2 bg-slate-50 px-3 py-2 text-xs font-semibold text-slate-500">
                  <span className="col-span-6">Concepto</span>
                  <span className="col-span-2 text-right">Cantidad</span>
                  <span className="col-span-2 text-right">Precio</span>
                  <span className="col-span-2 text-right">Importe</span>
                </div>
                {datos.lineas.map((l, i) => (
                  <div key={i} className="grid grid-cols-2 md:grid-cols-12 gap-2 px-3 py-2 border-t border-slate-100 items-center">
                    <Input value={l.concepto} onChange={e => cambiarLinea(i, 'concepto', e.target.value)} className="col-span-2 md:col-span-6 h-8 text-sm" />
                    <Input type="number" step="0.01" value={l.cantidad} onChange={e => cambiarLinea(i, 'cantidad', e.target.value)} className="md:col-span-2 h-8 text-sm text-right" />
                    <Input type="number" step="0.01" value={l.precio_unitario} onChange={e => cambiarLinea(i, 'precio_unitario', e.target.value)} className="md:col-span-2 h-8 text-sm text-right" />
                    <div className="md:col-span-2 flex items-center justify-end gap-1">
                      <span className="text-sm text-slate-700">
                        {euros((Number(l.cantidad) || 0) * (Number(l.precio_unitario) || 0) * (1 - (Number(l.descuento) || 0) / 100))}
                      </span>
                      <Button
                        size="sm" variant="ghost" className="h-7 w-7 p-0 text-slate-300 hover:text-red-500"
                        onClick={() => setDatos(p => ({ ...p, lineas: p.lineas.filter((_, idx) => idx !== i) }))}
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </Button>
                    </div>
                  </div>
                ))}
              </div>

              {facturaUrl && (
                <a href={facturaUrl} target="_blank" rel="noopener noreferrer" className="text-xs text-indigo-600 hover:underline">
                  Ver el archivo de la factura adjunta
                </a>
              )}
            </>
          )}
        </div>

        <div className="flex shrink-0 items-center justify-end gap-3 border-t border-slate-200 bg-white px-6 py-3">
          <Button variant="outline" onClick={cerrar}>Cancelar</Button>
          {!datos ? (
            <Button onClick={leer} disabled={!file || leyendo} className="bg-indigo-600 hover:bg-indigo-700 text-white gap-2">
              {leyendo ? <Loader2 className="h-4 w-4 animate-spin" /> : <Sparkles className="h-4 w-4" />}
              Leer factura
            </Button>
          ) : (
            <Button onClick={crear} disabled={guardando || !datos.lineas.length} className="bg-emerald-600 hover:bg-emerald-700 text-white">
              {guardando ? <Loader2 className="h-4 w-4 mr-1 animate-spin" /> : null}Crear compra
            </Button>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}