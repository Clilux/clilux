import { FileText, ShoppingCart, Receipt, Truck, Package, ClipboardList, ClipboardCheck, Euro, Scale, Wallet, TrendingUp, ShoppingBag, Landmark, Repeat, PiggyBank, ChartColumn, ArrowLeftRight, Settings2 } from 'lucide-react';

/** Secciones del ERP agrupadas. Las usan el menú superior y la página de inicio. */
export const GRUPOS_ERP = [
  {
    label: 'Ventas',
    icon: TrendingUp,
    items: [
      { id: 'facturas', label: 'Facturas', ruta: '/ErpFacturas', icon: Euro, desc: 'Facturación de venta y cobros' },
      { id: 'periodicas', label: 'Periódicas', ruta: '/ErpPeriodicas', icon: Repeat, desc: 'Cuotas que se facturan solas' },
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
    label: 'Informes',
    icon: ChartColumn,
    items: [
      { id: 'balance', label: 'Balance', ruta: '/ErpBalance', icon: Scale, desc: 'Facturado, cobrado y pendiente' },
      { id: 'resultados', label: 'Resultados', ruta: '/ErpResultados', icon: ChartColumn, desc: 'Ingresos, costes y lo que se gana' },
      { id: 'caja', label: 'Flujo de caja', ruta: '/ErpFlujoCaja', icon: ArrowLeftRight, desc: 'Dinero que entra y sale' },
      { id: 'banco', label: 'Banco', ruta: '/ErpBanco', icon: PiggyBank, desc: 'Dinero disponible y previsión' },
      { id: 'impuestos', label: 'Impuestos', ruta: '/ErpImpuestos', icon: Landmark, desc: 'Libros de IVA, 303 y 347' },
    ],
  },
  {
    label: 'Configuración',
    icon: Settings2,
    items: [
      { id: 'configuracion', label: 'Configuración del ERP', ruta: '/ErpConfiguracion', icon: Settings2, desc: 'Prefijos, impuestos y cuentas' },
    ],
  },
];