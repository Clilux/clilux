import { useMemo } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { getSessionToken } from '@/lib/passwordHash';

const llamar = async (action, extra = {}) => {
  const esTecnico = !!sessionStorage.getItem('technician_email');
  try {
    const res = await base44.functions.invoke('shellyProxy', {
      action, session_token: esTecnico ? getSessionToken() : undefined, ...extra,
    });
    return res.data?.data;
  } catch (e) {
    throw new Error(e.response?.data?.error || e.message);
  }
};

/** Cuentas de Shelly Cloud y sus lecturas, que se actualizan cada minuto. */
export function useShelly() {
  const queryClient = useQueryClient();

  const { data: cuentas = [], isLoading, error } = useQuery({
    queryKey: ['shelly-cuentas'],
    queryFn: () => llamar('list'),
  });

  const { data: lecturas = [], isFetching, error: errorLecturas, refetch } = useQuery({
    queryKey: ['shelly-lecturas'],
    queryFn: () => llamar('status'),
    enabled: cuentas.some(c => c.dispositivos?.length),
    refetchInterval: 60000,
    staleTime: 30000,
    retry: false,
  });

  // Valores indexados por la referencia que guardan los elementos del SCADA.
  const valores = useMemo(() => {
    const mapa = {};
    cuentas.forEach(c => {
      const lectura = lecturas.find(l => l.cuenta_id === c.id);
      (c.dispositivos || []).forEach(d => {
        const estado = lectura?.dispositivos?.[d.id];
        (estado?.valores || []).forEach(v => {
          mapa[`${c.id}|${d.id}|${v.key}`] = {
            texto: v.texto, label: v.label, online: estado.online, dispositivo: d.nombre || d.id, cuenta: c.nombre,
          };
        });
      });
    });
    return mapa;
  }, [cuentas, lecturas]);

  const refrescar = () => Promise.all([
    queryClient.invalidateQueries({ queryKey: ['shelly-cuentas'] }),
    queryClient.invalidateQueries({ queryKey: ['shelly-lecturas'] }),
  ]);

  return {
    cuentas,
    lecturas,
    valores,
    isLoading,
    isFetching,
    error: error || errorLecturas,
    actualizar: refetch,
    saveCuenta: async (record, id) => { await llamar('save', { record, id }); await refrescar(); },
    deleteCuenta: async (id) => { await llamar('delete', { id }); await refrescar(); },
  };
}