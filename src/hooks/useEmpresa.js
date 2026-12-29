import { useQuery } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';

export const cargarEmpresa = (companyId) =>
  base44.entities.Company.filter({ company_id: companyId }).then(r => r[0] || null);

/** Ficha de la empresa: membrete, prefijos de los documentos e impuestos. */
export function useEmpresa(companyId) {
  const { data = null } = useQuery({
    queryKey: ['erp-empresa', companyId],
    queryFn: () => cargarEmpresa(companyId),
    enabled: !!companyId,
  });
  return data;
}