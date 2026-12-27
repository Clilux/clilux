import React from 'react';
import { Link } from 'react-router-dom';
import { Boxes, LayoutDashboard } from 'lucide-react';
import ModoSwitchButton from '@/components/modo/ModoSwitchButton';
import ErpAccessGuard from '@/components/erp/ErpAccessGuard';
import { GRUPOS_ERP } from '@/lib/erp-menu';

export default function ErpLayout({ active, children }) {
  const grupoActivo = GRUPOS_ERP.find(g => g.items.some(i => i.id === active));
  const principal = [
    { label: 'Inicio', ruta: '/Erp', icon: LayoutDashboard, activo: active === 'inicio' },
    ...GRUPOS_ERP.map(g => ({ label: g.label, ruta: g.items[0].ruta, icon: g.icon, activo: g === grupoActivo })),
  ];

  return (
    <div className="min-h-screen bg-slate-100">
      {/* Cabecera del módulo */}
      <div className="bg-gradient-to-r from-indigo-800 to-violet-700 shadow-lg">
        <div className="max-w-[1800px] mx-auto px-4 md:px-6 lg:px-8 py-3 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-white/15 flex items-center justify-center shrink-0">
              <Boxes className="h-5 w-5 text-white" />
            </div>
            <div className="min-w-0">
              <p className="text-white font-bold leading-tight md:text-2xl">ERP</p>
              <p className="text-indigo-200 text-xs md:text-base truncate">Ventas · Compras · Informes</p>
            </div>
          </div>
          <ModoSwitchButton destino="servicios" />
        </div>

        {/* Grupos */}
        <nav aria-label="ERP" className="max-w-[1800px] mx-auto px-2 md:px-6 lg:px-8 flex gap-1 overflow-x-auto no-scrollbar">
          {principal.map(({ label, ruta, icon: Icon, activo }) => (
            <Link
              key={label}
              to={ruta}
              className={`flex items-center gap-2 px-3 sm:px-4 py-2.5 md:py-3 text-sm md:text-lg font-medium whitespace-nowrap border-b-2 transition-colors ${
                activo ? 'border-white text-white' : 'border-transparent text-indigo-200 hover:text-white'
              }`}
            >
              <Icon className="h-4 w-4 hidden sm:block" />
              {label}
            </Link>
          ))}
        </nav>
      </div>

      {/* Apartados del grupo activo */}
      {grupoActivo?.items.length > 1 && (
        <div className="bg-white border-b border-slate-200">
          <nav aria-label={grupoActivo.label} className="max-w-[1800px] mx-auto px-2 md:px-6 lg:px-8 py-2 flex gap-1 overflow-x-auto no-scrollbar">
            {grupoActivo.items.map(({ id, label, ruta, icon: Icon }) => (
              <Link
                key={id}
                to={ruta}
                className={`flex items-center gap-2 px-3 py-2 rounded-lg text-sm md:text-base font-medium whitespace-nowrap transition-colors ${
                  id === active ? 'bg-indigo-100 text-indigo-800' : 'text-slate-600 hover:bg-slate-100'
                }`}
              >
                <Icon className="h-4 w-4" />
                {label}
              </Link>
            ))}
          </nav>
        </div>
      )}

      <div className="max-w-[1800px] mx-auto p-3 sm:p-4 md:p-6 lg:p-8">
        <ErpAccessGuard>{children}</ErpAccessGuard>
      </div>
    </div>
  );
}