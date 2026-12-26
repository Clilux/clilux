import { FileText, ShoppingCart, Receipt, Truck, Package, ClipboardList, ClipboardCheck, Euro, Scale, Wallet, TrendingUp, ShoppingBag } from 'lucide-react';

/** Secciones del ERP agrupadas. Las usan el menú superior y la página de inicio. */
export const GRUPOS_ERP = [
  {
    label: 'Ventas',
    icon: TrendingUp,
    items: [
      { id: 'facturas', label: 'Facturas', ruta: '/ErpFacturas', icon: Euro, desc: 'Facturación de venta y cobros' },
      { id: 'presupuestos', label: 'Presupuestos', ruta: '/ErpPresupuestos', icon: FileText, desc: 'Ofertas a clientes' },
      { id: 'articulos', label: 'Artículos', ruta: '/ErpArticulos', icon: Package, desc: 'Catálogo y familias' },
      { id: 'partes', label: 'Partes', ruta: '/ErpPartes', icon: ClipboardCheck, desc: 'Trabajos internos del técnico' },
      { id: 'albaranes', label: 'Albaranes', ruta: '/ErpAlbaranes', icon: ClipboardList, desc: 'Documentos para el cliente' },
    ],
  },
  {
    label: 'Compras',
    icon: ShoppingBag,
    items: [
      { id: 'compras', label: 'Facturas proveedor', ruta: '/ErpCompras', icon: Receipt, desc: 'Compras de material' },
      { id: 'pedidos', label: 'Pedidos', ruta: '/ErpPedidos', icon: ShoppingCart, desc: 'Pedidos a proveedores' },
      { id: 'proveedores', label: 'Proveedores', ruta: '/ErpProveedores', icon: Truck, desc: 'Fichas y contactos' },
      { id: 'gastos', label: 'Gastos', ruta: '/ErpGastos', icon: Wallet, desc: 'Nóminas, seguros, recibos, comidas...' },
    ],
  },
  {
    label: 'Balance',
    icon: Scale,
    items: [
      { id: 'balance', label: 'Balance', ruta: '/ErpBalance', icon: Scale, desc: 'Facturado, cobrado y pendiente' },
    ],
  },
];