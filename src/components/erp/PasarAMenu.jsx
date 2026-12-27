import React from 'react';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';
import { ClipboardList, Euro, HardHat, ShoppingCart } from 'lucide-react';
import { DESTINOS_PRESUPUESTO } from '@/lib/documentos-erp';

const ICONOS = { pedido: ShoppingCart, obra: HardHat, albaran: ClipboardList, factura: Euro };

/** Menú para pasar un presupuesto a pedido, obra, albarán o factura. */
export default function PasarAMenu({ presupuesto, onElegir, children }) {
  const hechos = (presupuesto.destinos || []).map(d => d.tipo);
  return (
    <DropdownMenu modal={false}>
      <DropdownMenuTrigger asChild>{children}</DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        <DropdownMenuLabel>Pasar a</DropdownMenuLabel>
        {Object.entries(DESTINOS_PRESUPUESTO).map(([tipo, label]) => {
          const Icon = ICONOS[tipo];
          return (
            <DropdownMenuItem key={tipo} onSelect={() => onElegir(tipo)}>
              <Icon className="h-4 w-4 mr-2" />{label}
              {hechos.includes(tipo) && <span className="ml-2 text-xs text-violet-700">ya pasado</span>}
            </DropdownMenuItem>
          );
        })}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}