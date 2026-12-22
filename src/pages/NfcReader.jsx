import React, { useState, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import { base44 } from '@/api/base44Client';
import { useQuery } from '@tanstack/react-query';
import { createPageUrl } from '@/utils';
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Nfc, Loader2, CheckCircle2, AlertTriangle, ArrowRight, X, Smartphone } from 'lucide-react';
import NavHeader from '../components/navigation/NavHeader';
import { toast } from 'sonner';
import { nfcDisponible, enVistaPrevia, mensajeErrorNfc, leerTextoEtiqueta, parseEquipmentId } from '@/lib/nfc';

export default function NfcReader() {
  const navigate = useNavigate();
  const [scanning, setScanning] = useState(false);
  const [result, setResult] = useState(null);
  const [detalleError, setDetalleError] = useState('');
  const readerRef = useRef(null);
  const abortRef = useRef(null);

  const sessionTechEmail = sessionStorage.getItem('technician_email');
  const isSessionTech = !!sessionTechEmail;

  const nfcSupported = nfcDisponible();
  const vistaPrevia = enVistaPrevia();

  // Candidato a equipo: ID leído de la etiqueta o nº de serie de la propia etiqueta.
  const candidato = result?.equipmentId || result?.serialNumber || null;

  // Buscar datos del equipo encontrado
  const { data: foundEquipment, isLoading: loadingEquipment } = useQuery({
    queryKey: ['nfc-equipment-lookup', candidato, isSessionTech],
    queryFn: async () => {
      if (!candidato) return null;
      if (isSessionTech) {
        const res = await base44.functions.invoke('getCompanyData', {
          technician_email: sessionTechEmail,
          entity: 'equipment_detail',
          equipment_id: candidato,
        });
        return res.data?.data?.equipment || null;
      }
      const porId = await base44.entities.Equipment.filter({ id: candidato });
      if (porId[0]) return porId[0];
      const porEtiqueta = await base44.entities.Equipment.filter({ nfc_tag_id: candidato });
      return porEtiqueta[0] || null;
    },
    enabled: !!candidato,
  });

  const foundEquipmentId = foundEquipment?.id || result?.equipmentId || null;

  const pararLector = () => {
    try {
      abortRef.current?.abort();
    } catch {
      // El escaneo ya había terminado.
    }
    abortRef.current = null;
    if (readerRef.current) {
      readerRef.current.onreading = null;
      readerRef.current.onreadingerror = null;
      readerRef.current = null;
    }
  };

  const handleScan = async () => {
    if (!nfcSupported) {
      toast.error('Este navegador no soporta NFC. Usa Chrome en un móvil Android.');
      return;
    }
    setScanning(true);
    setResult(null);
    setDetalleError('');
    pararLector();

    try {
      const ndef = new window.NDEFReader();
      readerRef.current = ndef;
      abortRef.current = new AbortController();

      // Los manejadores se registran antes de escanear para no perder la lectura
      // de una etiqueta que ya está pegada al móvil.
      ndef.onreading = (event) => {
        const { rawText } = leerTextoEtiqueta(event.message);
        const serialNumber = event.serialNumber || null;
        const equipmentId = parseEquipmentId(rawText);

        setScanning(false);
        pararLector();

        if (equipmentId) {
          setResult({ ok: true, equipmentId, rawText });
          toast.success('¡Etiqueta leída!');
          return;
        }
        if (serialNumber) {
          setResult({ ok: true, serialNumber, rawText });
          toast.success('¡Etiqueta leída!');
          return;
        }
        setResult({ ok: false, rawText, message: 'La etiqueta no contiene datos legibles.' });
        toast.error('Etiqueta no reconocida');
      };

      ndef.onreadingerror = () => {
        setScanning(false);
        pararLector();
        setResult({ ok: false, message: 'No se pudo leer la etiqueta. Acércala de nuevo y mantén el móvil quieto.' });
        toast.error('No se pudo leer la etiqueta');
      };

      await ndef.scan({ signal: abortRef.current.signal });
      toast.info('Acerca la etiqueta NFC al dispositivo...');
    } catch (err) {
      setScanning(false);
      const detalle = err?.name ? `${err.name}${err.message ? `: ${err.message}` : ''}` : (err?.message || '');
      setDetalleError(detalle);
      setResult({ ok: false, message: mensajeErrorNfc(err) });
      toast.error(mensajeErrorNfc(err));
    }
  };

  const handleCancel = () => {
    setScanning(false);
    pararLector();
  };

  const handleReset = () => {
    pararLector();
    setResult(null);
    setDetalleError('');
  };

  const handleGoToEquipment = () => {
    if (foundEquipmentId) {
      navigate(createPageUrl(`EquipmentDetail?id=${foundEquipmentId}`));
    }
  };

  return (
    <div className="min-h-screen bg-slate-50 p-6">
      <div className="max-w-2xl mx-auto">
        <NavHeader title="Leer Etiqueta NFC" />

        {!nfcSupported && (
          <Card className="p-5 bg-amber-50 border border-amber-200 mb-4">
            <div className="flex items-start gap-3">
              <AlertTriangle className="h-5 w-5 text-amber-600 mt-0.5 shrink-0" />
              <div>
                <p className="font-medium text-amber-800">NFC no disponible en este dispositivo</p>
                <p className="text-sm text-amber-700 mt-1">
                  La lectura NFC solo funciona en Chrome para Android, con el NFC del móvil activado. En iPhone, ordenador o dentro del editor no está disponible. Puedes seguir usando el escaneo por foto.
                </p>
                {vistaPrevia && (
                  <p className="text-sm text-amber-700 mt-1 font-medium">
                    Estás viendo la app dentro del editor: abre la app publicada en Chrome en tu móvil Android para leer etiquetas.
                  </p>
                )}
                <p className="text-sm text-amber-700 mt-1">
                  Si la etiqueta se grabó desde la app, no necesitas esta pantalla: acerca el móvil a la etiqueta y se abrirá la ficha del equipo automáticamente.
                </p>
              </div>
            </div>
          </Card>
        )}

        <Card className="p-6 bg-white border-0 shadow-sm">
          <div className="text-center">
            <div className="w-20 h-20 rounded-full bg-blue-100 flex items-center justify-center mx-auto mb-4">
              <Nfc className="h-10 w-10 text-blue-600" />
            </div>
            <h2 className="text-xl font-semibold text-slate-800 mb-2">
              Escanear Etiqueta NFC
            </h2>
            <p className="text-slate-500 mb-6">
              Acerca una etiqueta NFC al dispositivo para abrir la ficha del equipo asociado
            </p>

            {!scanning && !result && (
              <Button
                onClick={handleScan}
                disabled={!nfcSupported}
                className="bg-blue-600 hover:bg-blue-700 w-full"
              >
                <Nfc className="h-5 w-5 mr-2" />
                Iniciar Escaneo
              </Button>
            )}

            {scanning && (
              <div className="py-8">
                <div className="relative w-16 h-16 mx-auto mb-4">
                  <div className="absolute inset-0 rounded-full bg-blue-500/20 animate-ping" />
                  <div className="relative w-16 h-16 rounded-full bg-blue-500/10 flex items-center justify-center">
                    <Nfc className="h-8 w-8 text-blue-600 animate-pulse" />
                  </div>
                </div>
                <p className="text-slate-700 font-medium">Esperando etiqueta NFC...</p>
                <p className="text-sm text-slate-500 mt-2 flex items-center justify-center gap-1">
                  <Smartphone className="h-3.5 w-3.5" />
                  Acerca la etiqueta al dorso del móvil
                </p>
                <Button variant="outline" onClick={handleCancel} className="mt-4">
                  <X className="h-4 w-4 mr-2" /> Cancelar
                </Button>
              </div>
            )}

            {result && !scanning && (
              <div className="mt-2">
                {result.ok && loadingEquipment ? (
                  <div className="p-4 rounded-lg bg-slate-50 border border-slate-200 flex items-center justify-center py-6">
                    <Loader2 className="h-6 w-6 animate-spin text-slate-500" />
                  </div>
                ) : result.ok && foundEquipment ? (
                  <div className="p-4 rounded-lg bg-green-50 border border-green-200">
                    <div className="flex items-center justify-center gap-2 mb-3">
                      <CheckCircle2 className="h-6 w-6 text-green-600" />
                      <h3 className="font-semibold text-green-800">Equipo Encontrado</h3>
                    </div>
                    <div className="space-y-2 text-left bg-white p-3 rounded-lg">
                      <div>
                        <span className="text-sm text-slate-500">Equipo:</span>
                        <span className="ml-2 font-medium text-slate-800">
                          {foundEquipment.reference_name || `${foundEquipment.brand} ${foundEquipment.model}`}
                        </span>
                      </div>
                      <div>
                        <span className="text-sm text-slate-500">Marca:</span>
                        <span className="ml-2 font-medium text-slate-800">{foundEquipment.brand}</span>
                      </div>
                      <div>
                        <span className="text-sm text-slate-500">Modelo:</span>
                        <span className="ml-2 font-medium text-slate-800">{foundEquipment.model}</span>
                      </div>
                      {foundEquipment.location && (
                        <div>
                          <span className="text-sm text-slate-500">Ubicación:</span>
                          <span className="ml-2 font-medium text-slate-800">{foundEquipment.location}</span>
                        </div>
                      )}
                    </div>
                    <Button onClick={handleGoToEquipment} className="w-full mt-4 bg-green-600 hover:bg-green-700">
                      Ver Detalles del Equipo <ArrowRight className="h-4 w-4 ml-2" />
                    </Button>
                  </div>
                ) : (
                  <div className="p-4 rounded-lg bg-amber-50 border border-amber-200">
                    <div className="flex items-center justify-center gap-2 mb-2">
                      <AlertTriangle className="h-6 w-6 text-amber-600" />
                      <h3 className="font-semibold text-amber-800">
                        {result.ok ? 'Etiqueta leída, equipo no encontrado' : 'No se pudo leer la etiqueta'}
                      </h3>
                    </div>
                    <p className="text-sm text-amber-700">
                      {result.ok
                        ? 'La etiqueta se ha leído, pero no hay ningún equipo asociado a ella. Asígnala desde la ficha del equipo con el botón "Asignar NFC".'
                        : result.message}
                    </p>
                    {result.rawText && (
                      <p className="text-xs text-amber-600 mt-2 break-all bg-amber-100/50 p-2 rounded">
                        Contenido: {result.rawText}
                      </p>
                    )}
                    {detalleError && (
                      <p className="text-[11px] text-amber-700/80 mt-2 break-all font-mono">Detalle: {detalleError}</p>
                    )}
                  </div>
                )}

                <Button
                  variant="outline"
                  onClick={handleReset}
                  className="w-full mt-4"
                >
                  Escanear Otra Etiqueta
                </Button>
              </div>
            )}
          </div>
        </Card>

        <div className="mt-6 p-4 rounded-lg bg-blue-50 border border-blue-200">
          <h4 className="font-medium text-blue-900 mb-2">¿Cómo funciona?</h4>
          <ul className="text-sm text-blue-800 space-y-1">
            <li>• Acerca el móvil a una etiqueta grabada desde la app: se abre la ficha del equipo (Android e iPhone)</li>
            <li>• Pulsa "Iniciar Escaneo" para leer la etiqueta dentro de la app (solo Chrome en Android)</li>
            <li>• Para grabar una etiqueta, usa el botón "Asignar NFC" en la ficha del equipo</li>
          </ul>
        </div>
      </div>
    </div>
  );
}