import React, { useState } from 'react';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Sparkles, Loader2, Trash2, Save, ArrowRight, MapPin, Clock } from 'lucide-react';
import { base44 } from '@/api/base44Client';
import { toast } from 'sonner';
import { format } from 'date-fns';
import { usePartesTrabajo } from '@/hooks/usePartesTrabajo';

const ESQUEMA = {
  type: 'object',
  properties: {
    partes: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          client_id: { type: 'string' },
          client_name: { type: 'string' },
          obra_id: { type: 'string' },
          descripcion: { type: 'string' },
          horas: { type: 'number' },
          materiales: { type: 'string' },
        },
        required: ['client_name', 'descripcion', 'horas'],
      },
    },
  },
  required: ['partes'],
};

const norm = (s) => (s || '').toLowerCase().trim();

/**
 * Asistente de partes al terminar la jornada.
 * El trabajador cuenta lo que ha hecho con sus palabras y la IA lo reparte
 * en un parte por cada sitio, listo para revisar y guardar.
 */
export default function PartesIAWizard({ registro, horasSugeridas, onClose }) {
  const { clients, obras, saveParte } = usePartesTrabajo({ withPartes: false });
  const [paso, setPaso] = useState('intro'); // intro | chat | revision
  const [texto, setTexto] = useState('');
  const [analizando, setAnalizando] = useState(false);
  const [partes, setPartes] = useState([]);
  const [guardando, setGuardando] = useState(false);

  const fecha = (registro?.fecha || format(new Date(), 'yyyy-MM-dd')).slice(0, 10);
  const horas = Number(horasSugeridas ?? registro?.horas_efectivas ?? registro?.horas_normales ?? 0);

  const analizar = async () => {
    if (!texto.trim()) { toast.error('Cuéntame qué has hecho hoy'); return; }
    setAnalizando(true);
    try {
      const clientesTxt = clients.map(c => `- ${c.name} (id: ${c.id})`).join('\n');
      const obrasTxt = obras.map(o => `- ${o.nombre} (id: ${o.id}, cliente_id: ${o.client_id || ''})`).join('\n');
      const prompt = `Eres el asistente de partes de trabajo de una empresa de mantenimiento de climatización e instalaciones.
Un trabajador acaba de fichar la salida. Jornada: ${horas} h efectivas. Fecha: ${fecha}.
Esto es lo que cuenta (texto libre, puede ser desordenado y con abreviaturas):
"""${texto}"""
Convierte esa explicación en PARTES DE TRABAJO: uno por cada sitio o cliente distinto. Si ha estado en varios sitios, devuelve varios partes.
Reglas:
- Usa SOLO clientes de la lista, copiando su id exacto en client_id y su nombre en client_name. Si no identificas el cliente, deja client_id vacío y pon en client_name el nombre tal cual lo dijo el trabajador.
- Si menciona una obra de la lista, pon su id en obra_id; si no, deja obra_id vacío.
- descripcion: resumen profesional y breve de los trabajos realizados, sin inventar nada que no aparezca en el texto.
- horas: horas dedicadas en ese sitio, en decimal. Si no las dice, reparte las ${horas} h de la jornada entre los sitios de forma razonable.
- materiales: materiales o repuestos usados en una sola línea (ej. "2 filtros G4, 1 kg R410A"); vacío si no menciona ninguno.
- No inventes visitas, clientes ni trabajos que el trabajador no haya mencionado.
Clientes:
${clientesTxt || '(sin clientes cargados)'}
Obras:
${obrasTxt || '(sin obras)'}`;

      const res = await base44.integrations.Core.InvokeLLM({ prompt, response_json_schema: ESQUEMA });
      const lista = (res?.partes || []).map(p => {
        const porId = clients.find(c => c.id === p.client_id);
        const porNombre = clients.find(c => norm(c.name) === norm(p.client_name))
          || clients.find(c => norm(c.name).includes(norm(p.client_name)) || norm(p.client_name).includes(norm(c.name)));
        const cliente = porId || porNombre;
        return {
          client_id: cliente?.id || '',
          client_name: cliente?.name || p.client_name || '',
          obra_id: obras.some(o => o.id === p.obra_id) ? p.obra_id : '',
          descripcion: p.descripcion || '',
          horas: Number(p.horas) || 0,
          materiales: p.materiales || '',
        };
      });
      if (!lista.length) {
        toast.error('No he identificado ningún sitio. Nombra los clientes y vuelve a intentarlo.');
        return;
      }
      setPartes(lista);
      setPaso('revision');
    } catch (e) {
      toast.error(e?.message || 'No se pudo analizar el texto');
    } finally {
      setAnalizando(false);
    }
  };

  const setCampo = (i, campo, valor) => setPartes(prev => prev.map((p, idx) => idx === i ? { ...p, [campo]: valor } : p));

  const guardar = async () => {
    if (partes.some(p => !p.client_id || !(Number(p.horas) > 0))) {
      toast.error('Completa el cliente y las horas de cada parte');
      return;
    }
    setGuardando(true);
    try {
      for (const p of partes) {
        const obra = obras.find(o => o.id === p.obra_id);
        await saveParte({
          fecha,
          horas: Number(p.horas),
          client_id: p.client_id,
          client_name: clients.find(c => c.id === p.client_id)?.name || p.client_name,
          obra_id: p.obra_id || '',
          obra_nombre: obra?.nombre || '',
          descripcion: p.descripcion,
          notas: p.materiales ? `Materiales: ${p.materiales}` : '',
          registro_horario_id: registro?.id || '',
        });
      }
      toast.success(partes.length === 1 ? 'Parte registrado' : `${partes.length} partes registrados`);
      onClose();
    } catch (e) {
      toast.error(e?.message || 'No se pudieron guardar los partes');
    } finally {
      setGuardando(false);
    }
  };

  return (
    <Dialog open onOpenChange={onClose}>
      <DialogContent className="max-w-lg max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Sparkles className="h-5 w-5 text-brand-600" />
            {paso === 'revision' ? 'Revisa tus partes' : 'Partes del día'}
          </DialogTitle>
        </DialogHeader>

        {paso === 'intro' && (
          <div className="space-y-4 pt-1">
            <div className="rounded-xl bg-brand-50 border border-brand-100 p-4">
              <p className="font-semibold text-slate-800">¿Quieres dejar los partes de hoy?</p>
              <p className="text-sm text-slate-600 mt-1">
                Te hago un par de preguntas y los relleno por ti. Si has estado en varios sitios,
                te creo un parte para cada uno.
              </p>
            </div>
            <div className="flex items-center gap-4 text-xs text-slate-500">
              <span className="flex items-center gap-1"><Clock className="h-3.5 w-3.5" /> {horas || 0} h fichadas</span>
              <span className="flex items-center gap-1"><MapPin className="h-3.5 w-3.5" /> un parte por sitio</span>
            </div>
            <div className="flex justify-end gap-2 pt-1">
              <Button variant="outline" onClick={onClose}>Ahora no</Button>
              <Button onClick={() => setPaso('chat')} className="bg-brand-600 hover:bg-brand-700 text-white">
                Sí, ayúdame <ArrowRight className="h-4 w-4 ml-1" />
              </Button>
            </div>
          </div>
        )}

        {paso === 'chat' && (
          <div className="space-y-3 pt-1">
            <p className="text-sm text-slate-600">
              Cuéntame con tus palabras dónde has estado y qué has hecho. Nombra los clientes
              y, si has ido a varios sitios, dilo en orden.
            </p>
            <textarea
              className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm min-h-[130px] resize-none focus:outline-none focus:ring-1 focus:ring-ring"
              value={texto}
              onChange={e => setTexto(e.target.value)}
              placeholder="Ej: Por la mañana en Clínica Sol cambiando los filtros de la máquina del techo, unas 3 horas, usé 2 filtros. Luego en Bar Madrid 2 horas arreglando el aire que no enfriaba."
            />
            <ul className="text-xs text-slate-500 space-y-0.5">
              <li>· Dónde has estado (nombre del cliente)</li>
              <li>· Qué has hecho</li>
              <li>· Materiales usados</li>
              <li>· Horas en cada sitio</li>
            </ul>
            <div className="flex justify-end gap-2 pt-1">
              <Button variant="outline" onClick={onClose} disabled={analizando}>Cancelar</Button>
              <Button onClick={analizar} disabled={analizando} className="bg-brand-600 hover:bg-brand-700 text-white">
                {analizando ? <Loader2 className="h-4 w-4 mr-2 animate-spin" /> : <Sparkles className="h-4 w-4 mr-2" />}
                {analizando ? 'Preparando...' : 'Generar partes'}
              </Button>
            </div>
          </div>
        )}

        {paso === 'revision' && (
          <div className="space-y-3 pt-1">
            <p className="text-sm text-slate-600">
              He preparado {partes.length === 1 ? 'este parte' : `estos ${partes.length} partes`}. Revisa y corrige lo que haga falta.
            </p>

            {partes.map((p, i) => {
              const obrasCliente = p.client_id
                ? obras.filter(o => !o.client_id || o.client_id === p.client_id)
                : obras;
              return (
                <div key={i} className="rounded-xl border border-slate-200 p-3 space-y-2.5">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-semibold text-slate-500 uppercase tracking-wide">
                      Parte {i + 1}
                    </span>
                    {partes.length > 1 && (
                      <Button variant="ghost" size="icon" className="h-7 w-7 text-slate-400 hover:text-red-500"
                        onClick={() => setPartes(prev => prev.filter((_, idx) => idx !== i))}>
                        <Trash2 className="h-3.5 w-3.5" />
                      </Button>
                    )}
                  </div>

                  <div>
                    <Label className="text-xs">Cliente *</Label>
                    <Select value={p.client_id || ''} onValueChange={v => setPartes(prev => prev.map((x, idx) => idx === i ? { ...x, client_id: v, obra_id: '' } : x))}>
                      <SelectTrigger className="mt-1"><SelectValue placeholder={p.client_name || 'Seleccionar cliente...'} /></SelectTrigger>
                      <SelectContent>
                        {clients.map(c => <SelectItem key={c.id} value={c.id}>{c.name}</SelectItem>)}
                      </SelectContent>
                    </Select>
                    {!p.client_id && p.client_name && (
                      <p className="text-xs text-amber-600 mt-1">No encontré «{p.client_name}» en tus clientes: elígelo de la lista.</p>
                    )}
                  </div>

                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <Label className="text-xs">Horas *</Label>
                      <Input type="number" step="0.25" min="0" className="mt-1" value={p.horas}
                        onChange={e => setCampo(i, 'horas', e.target.value)} />
                    </div>
                    <div>
                      <Label className="text-xs">Obra</Label>
                      <Select value={p.obra_id || 'none'} onValueChange={v => setCampo(i, 'obra_id', v === 'none' ? '' : v)}>
                        <SelectTrigger className="mt-1"><SelectValue placeholder="Sin obra" /></SelectTrigger>
                        <SelectContent>
                          <SelectItem value="none">Sin obra</SelectItem>
                          {obrasCliente.map(o => <SelectItem key={o.id} value={o.id}>{o.nombre}</SelectItem>)}
                        </SelectContent>
                      </Select>
                    </div>
                  </div>

                  <div>
                    <Label className="text-xs">Trabajos realizados</Label>
                    <textarea
                      className="w-full mt-1 rounded-md border border-input bg-background px-3 py-2 text-sm min-h-[70px] resize-none focus:outline-none focus:ring-1 focus:ring-ring"
                      value={p.descripcion}
                      onChange={e => setCampo(i, 'descripcion', e.target.value)}
                      placeholder="Qué has hecho en este sitio" />
                  </div>

                  <div>
                    <Label className="text-xs">Materiales usados</Label>
                    <Input className="mt-1" value={p.materiales}
                      onChange={e => setCampo(i, 'materiales', e.target.value)}
                      placeholder="Ej: 2 filtros G4, 1 kg R410A" />
                  </div>
                </div>
              );
            })}

            <div className="flex justify-between gap-2 pt-1">
              <Button variant="ghost" onClick={() => setPaso('chat')} disabled={guardando} className="text-slate-500">
                Volver a describirlo
              </Button>
              <Button onClick={guardar} disabled={guardando} className="bg-emerald-600 hover:bg-emerald-700 text-white">
                {guardando ? <Loader2 className="h-4 w-4 mr-2 animate-spin" /> : <Save className="h-4 w-4 mr-2" />}
                {guardando ? 'Guardando...' : (partes.length === 1 ? 'Guardar parte' : 'Guardar partes')}
              </Button>
            </div>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}