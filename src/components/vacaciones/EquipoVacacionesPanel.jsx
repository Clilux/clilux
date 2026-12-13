import React, { useState } from 'react';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { ChevronDown, ChevronRight, Pencil, CalendarDays, History } from 'lucide-react';
import { format, parseISO } from 'date-fns';
import { es } from 'date-fns/locale';
import {
  DIAS_VACACIONES_DEFECTO, diasDeAusencia, diasLaborablesDe,
  colorTrabajador, iniciales,
} from '@/lib/vacaciones-utils';

const TIPOS = {
  vacaciones: 'Vacaciones', baja_medica: 'Baja médica', permiso: 'Permiso',
  asunto_propio: 'Asunto propio', maternidad_paternidad: 'Mat./Paternidad', otro: 'Otro',
};

const ESTADOS = {
  pendiente: { label: 'Pendiente', cls: 'bg-amber-100 text-amber-700' },
  aprobada: { label: 'Aprobada', cls: 'bg-emerald-100 text-emerald-700' },
  rechazada: { label: 'Rechazada', cls: 'bg-red-100 text-red-700' },
};

/**
 * Panel del gerente: vacaciones disfrutadas por trabajador y su historial completo
 * (todos los años) desplegable. También lo ve quien tenga el permiso
 * `ver_vacaciones_todos` (en ese caso sin botón de configuración).
 */
export default function EquipoVacacionesPanel({ technicians = [], ausencias = [], canManage, onEditDias }) {
  const [abiertoId, setAbiertoId] = useState(null);
  const anio = new Date().getFullYear();
  const esDeTech = (a, t) => a.technician_email === t.email || a.technician_email === t.user_email;
  const activos = technicians.filter(t => t.status !== 'inactive');

  const filas = activos.map((t, i) => {
    const lab = diasLaborablesDe(t);
    const anuales = t.vacaciones_anuales ?? DIAS_VACACIONES_DEFECTO;
    const anteriores = t.vacaciones_dias_usados_anteriores ?? 0;
    const propias = ausencias.filter(a => esDeTech(a, t));
    const vac = propias.filter(a => a.tipo === 'vacaciones');
    const diasAnio = (estado) => vac
      .filter(a => !estado || a.estado === estado)
      .flatMap(a => diasDeAusencia(a, lab))
      .filter(d => d.startsWith(String(anio)));
    const disfrutados = diasAnio('aprobada').length;
    const pendientes = diasAnio('pendiente').length;
    const totalUsados = anteriores + disfrutados;
    const restantes = Math.max(0, anuales - totalUsados);
    return { tech: t, index: i, lab, anuales, anteriores, disfrutados, pendientes, totalUsados, restantes, historial: propias };
  });

  return (
    <div className="space-y-3">
      <div className="flex items-center gap-2">
        <CalendarDays className="h-4 w-4 text-brand-500" />
        <h3 className="font-semibold text-slate-700 text-sm">Vacaciones disfrutadas por trabajador · {anio}</h3>
      </div>

      {filas.length === 0 && (
        <Card className="p-8 text-center bg-white border-0 shadow-sm">
          <p className="text-slate-500 text-sm">No hay trabajadores activos en la empresa.</p>
        </Card>
      )}

      {filas.map((f) => {
        const abierto = abiertoId === f.tech.id;
        const pct = f.anuales > 0 ? Math.min(100, Math.round((f.totalUsados / f.anuales) * 100)) : 0;

        const porAnio = {};
        [...f.historial]
          .sort((a, b) => (b.fecha_inicio || '').localeCompare(a.fecha_inicio || ''))
          .forEach(a => {
            const y = (a.fecha_inicio || '').slice(0, 4) || '—';
            (porAnio[y] = porAnio[y] || []).push(a);
          });
        const anios = Object.keys(porAnio).sort((a, b) => b.localeCompare(a));

        return (
          <Card key={f.tech.id} className="p-4 bg-white border-0 shadow-sm">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-full flex items-center justify-center text-white text-sm font-bold shrink-0"
                style={{ backgroundColor: colorTrabajador(f.index) }}>
                {iniciales(f.tech.name)}
              </div>
              <div className="flex-1 min-w-0">
                <p className="font-semibold text-slate-800 text-sm truncate">{f.tech.name}</p>
                <p className="text-xs text-slate-500">
                  <strong className="text-emerald-600">{f.disfrutados}d disfrutados</strong>
                  {f.pendientes > 0 && <> · <span className="text-amber-600">{f.pendientes}d pendientes</span></>}
                  {f.anteriores > 0 && <> · {f.anteriores}d antes</>}
                  {' · '}{f.restantes} de {f.anuales} disponibles
                </p>
              </div>
              {canManage && (
                <Button variant="ghost" size="icon" className="h-8 w-8 text-slate-400 hover:text-blue-600 shrink-0"
                  onClick={() => onEditDias?.(f.tech)} title="Configurar días anuales">
                  <Pencil className="h-3.5 w-3.5" />
                </Button>
              )}
              <Button variant="outline" size="sm" className="h-8 text-xs gap-1 shrink-0"
                onClick={() => setAbiertoId(abierto ? null : f.tech.id)}>
                <History className="h-3.5 w-3.5" />
                {abierto ? 'Ocultar' : 'Historial'}
                {abierto ? <ChevronDown className="h-3.5 w-3.5" /> : <ChevronRight className="h-3.5 w-3.5" />}
              </Button>
            </div>

            <div className="mt-3 h-2 bg-slate-100 rounded-full overflow-hidden">
              <div className={`h-full rounded-full ${pct >= 100 ? 'bg-red-500' : pct >= 80 ? 'bg-orange-400' : 'bg-blue-500'}`}
                style={{ width: `${pct}%` }} />
            </div>

            {abierto && (
              <div className="mt-4 pt-4 border-t border-slate-100">
                {anios.length === 0 ? (
                  <p className="text-xs text-slate-400">Sin ausencias registradas.</p>
                ) : (
                  <div className="space-y-4">
                    {anios.map((y) => {
                      const totalAnio = porAnio[y]
                        .filter(a => a.tipo === 'vacaciones' && a.estado === 'aprobada')
                        .flatMap(a => diasDeAusencia(a, f.lab)).length;
                      return (
                        <div key={y}>
                          <div className="flex items-center gap-2 mb-2">
                            <span className="text-xs font-bold text-slate-700">{y}</span>
                            {totalAnio > 0 && (
                              <span className="text-[11px] text-emerald-600 font-medium">{totalAnio} días de vacaciones disfrutados</span>
                            )}
                          </div>
                          <div className="space-y-1.5">
                            {porAnio[y].map(a => {
                              const dias = diasDeAusencia(a, f.lab).length;
                              const est = ESTADOS[a.estado] || ESTADOS.pendiente;
                              return (
                                <div key={a.id} className="flex items-center gap-2 flex-wrap bg-slate-50 rounded-lg px-3 py-2">
                                  <Badge className="bg-slate-200 text-slate-600 border-0 text-[10px]">{TIPOS[a.tipo] || a.tipo}</Badge>
                                  <Badge className={`${est.cls} border-0 text-[10px]`}>{est.label}</Badge>
                                  <span className="text-xs text-slate-600">
                                    {a.fecha_inicio && format(parseISO(a.fecha_inicio), 'd MMM', { locale: es })}
                                    {' → '}
                                    {a.fecha_fin && format(parseISO(a.fecha_fin), 'd MMM', { locale: es })}
                                  </span>
                                  <span className="text-xs font-semibold text-blue-600">{dias}d</span>
                                  {a.motivo && <span className="text-[11px] text-slate-400 italic truncate max-w-[45%]">{a.motivo}</span>}
                                </div>
                              );
                            })}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            )}
          </Card>
        );
      })}
    </div>
  );
}