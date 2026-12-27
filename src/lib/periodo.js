import { enPeriodo } from '@/lib/finanzas';

const MESES = ['Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio', 'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre'];

/** Partes del año que se pueden elegir: T1-T4 = trimestres, M01-M12 = meses. */
export const PARTES = {
  anio: 'Todo el año',
  T1: '1º trimestre',
  T2: '2º trimestre',
  T3: '3º trimestre',
  T4: '4º trimestre',
  ...Object.fromEntries(MESES.map((m, i) => [`M${String(i + 1).padStart(2, '0')}`, m])),
};

export const anioActual = () => String(new Date().getFullYear());

/** Periodo sin filtrar. */
export const SIN_PERIODO = { anio: 'todos', parte: 'anio' };
export const hayPeriodo = (p) => p.anio !== 'todos' || !!p.meses;

/** Documentos cuya fecha cae en el periodo elegido. */
export function filtrarPeriodo(lista = [], periodo, campo = 'fecha') {
  if (periodo.meses) return enPeriodo(lista, periodo.meses, campo);
  if (periodo.anio === 'todos') return lista;
  const { anio, parte } = periodo;
  return lista.filter(d => {
    const f = String(d?.[campo] || '');
    if (!f.startsWith(anio)) return false;
    const mes = Number(f.slice(5, 7));
    if (parte.startsWith('T')) return Math.ceil(mes / 3) === Number(parte[1]);
    if (parte.startsWith('M')) return mes === Number(parte.slice(1));
    return true;
  });
}

export function nombrePeriodo(p) {
  if (p.meses) return p.meses > 1 ? `Últimos ${p.meses} meses` : 'Último mes';
  if (p.anio === 'todos') return 'Histórico completo';
  return p.parte === 'anio' ? `Año ${p.anio}` : `${PARTES[p.parte]} de ${p.anio}`;
}