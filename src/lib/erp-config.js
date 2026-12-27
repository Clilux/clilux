// Configuración del módulo ERP (presupuestos, pedidos, compras y proveedores)

export const ESTADOS = {
  presupuesto: {
    borrador: { label: 'Borrador', color: 'bg-slate-100 text-slate-600' },
    enviado: { label: 'Enviado', color: 'bg-blue-100 text-blue-700' },
    aceptado: { label: 'Aceptado', color: 'bg-emerald-100 text-emerald-700' },
    rechazado: { label: 'Rechazado', color: 'bg-red-100 text-red-700' },
    // Se pone solo al generar un pedido, una obra, un albarán o una factura.
    convertido: { label: 'Pasado a…', color: 'bg-violet-100 text-violet-700' },
  },
  pedido: {
    borrador: { label: 'Borrador', color: 'bg-slate-100 text-slate-600' },
    enviado: { label: 'Enviado', color: 'bg-blue-100 text-blue-700' },
    recibido_parcial: { label: 'Recibido parcial', color: 'bg-amber-100 text-amber-700' },
    recibido: { label: 'Recibido', color: 'bg-emerald-100 text-emerald-700' },
    cancelado: { label: 'Cancelado', color: 'bg-red-100 text-red-700' },
  },
  compra: {
    pendiente: { label: 'Pendiente de pago', color: 'bg-amber-100 text-amber-700' },
    parcial: { label: 'Pago parcial', color: 'bg-blue-100 text-blue-700' },
    pagada: { label: 'Pagada', color: 'bg-emerald-100 text-emerald-700' },
    impagada: { label: 'Impagada', color: 'bg-red-100 text-red-700' },
  },
  gasto: {
    pendiente: { label: 'Pendiente de pago', color: 'bg-amber-100 text-amber-700' },
    parcial: { label: 'Pago parcial', color: 'bg-blue-100 text-blue-700' },
    pagada: { label: 'Pagado', color: 'bg-emerald-100 text-emerald-700' },
  },
  factura: {
    pendiente: { label: 'Pendiente de cobro', color: 'bg-amber-100 text-amber-700' },
    parcial: { label: 'Parcialmente cobrado', color: 'bg-blue-100 text-blue-700' },
    aplazado: { label: 'Pago aplazado', color: 'bg-violet-100 text-violet-700' },
    cobrada: { label: 'Cobrada', color: 'bg-emerald-100 text-emerald-700' },
    impagada: { label: 'Impagada', color: 'bg-red-100 text-red-700' },
  },
};

export const DOCS = {
  presupuesto: {
    label: 'Presupuesto',
    plural: 'Presupuestos',
    prefix: 'PRES',
    party: 'cliente',
    ruta: '/ErpPresupuestos',
  },
  pedido: {
    label: 'Pedido',
    plural: 'Pedidos',
    prefix: 'PED',
    party: 'proveedor',
    ruta: '/ErpPedidos',
  },
  compra: {
    label: 'Factura proveedor',
    plural: 'Facturas proveedor',
    prefix: 'FAC',
    party: 'proveedor',
    ruta: '/ErpCompras',
  },
  factura: {
    label: 'Factura',
    plural: 'Facturas',
    prefix: 'FRA',
    party: 'cliente',
    ruta: '/ErpFacturas',
  },
};

export const ENTIDADES = {
  presupuesto: 'Presupuesto',
  albaran: 'AlbaranTrabajo',
  pedido: 'Pedido',
  compra: 'Compra',
  gasto: 'Gasto',
  factura: 'Factura',
  proveedor: 'Proveedor',
  articulo: 'CatalogoProducto',
  familia: 'FamiliaProducto',
  banco: 'SaldoBanco',
};

export const UNIDADES = ['ud', 'm', 'm2', 'm3', 'kg', 'l', 'h', 'pa', 'global'];

// Precio de compra = PVP menos el descuento de compra
export function precioCompra(a) {
  const pvp = Number(a?.pvp) || 0;
  const dto = Number(a?.descuento_compra) || 0;
  return Math.round(pvp * (1 - dto / 100) * 100) / 100;
}

// Precio de venta = precio de compra más el porcentaje de venta
export function precioVenta(a) {
  const compra = precioCompra(a);
  const pct = Number(a?.porcentaje_venta) || 0;
  return Math.round(compra * (1 + pct / 100) * 100) / 100;
}

// Margen de compra = diferencia entre PVP y precio de compra (en € y en % sobre PVP)
export function margenCompra(a) {
  const pvp = Number(a?.pvp) || 0;
  const importe = Math.round((pvp - precioCompra(a)) * 100) / 100;
  return { importe, pct: pvp > 0 ? Math.round((importe / pvp) * 10000) / 100 : 0 };
}

// Margen de venta = diferencia entre precio de venta y precio de compra (en € y en % sobre compra)
export function margenVenta(a) {
  const compra = precioCompra(a);
  const importe = Math.round((precioVenta(a) - compra) * 100) / 100;
  return { importe, pct: compra > 0 ? Math.round((importe / compra) * 10000) / 100 : 0 };
}

// ── Stock ────────────────────────────────────────────────────────
// Solo se controla el stock de los artículos marcados expresamente.
export function controlaStock(a) {
  return a?.control_stock === true;
}

export function stockActual(a) {
  return Number(a?.stock) || 0;
}

export function stockMinimo(a) {
  return Number(a?.stock_minimo) || 0;
}

// Falta de stock: artículo marcado cuyo stock actual está en el mínimo o por debajo.
export function bajoStockMinimo(a) {
  return controlaStock(a) && stockActual(a) <= stockMinimo(a);
}

export const IVA_DEFECTO = 21;

export const FORMAS_PAGO = {
  contado: 'Contado',
  transferencia: 'Transferencia',
  tarjeta: 'Tarjeta',
  domiciliado: 'Domiciliado',
};

// Totales de un documento a partir de sus líneas e IVA
export function calcTotales(lineas = [], iva = IVA_DEFECTO) {
  const subtotal = lineas.reduce((s, l) => {
    const base = (Number(l.cantidad) || 0) * (Number(l.precio_unitario) || 0);
    return s + base * (1 - (Number(l.descuento) || 0) / 100);
  }, 0);
  const ivaPct = Number(iva) || 0;
  const round = (n) => Math.round(n * 100) / 100;
  return {
    subtotal: round(subtotal),
    iva_importe: round(subtotal * ivaPct / 100),
    total: round(subtotal * (1 + ivaPct / 100)),
  };
}

// Siguiente número de documento: PRES-2026-003
export function siguienteNumero(prefix, lista = []) {
  const year = new Date().getFullYear();
  const head = `${prefix}-${year}-`;
  const max = lista
    .map(d => (d.numero || '').startsWith(head) ? parseInt(d.numero.slice(head.length), 10) || 0 : 0)
    .reduce((a, b) => Math.max(a, b), 0);
  return `${head}${String(max + 1).padStart(3, '0')}`;
}

export function euros(n) {
  if (n === null || n === undefined || n === '') return '—';
  return `${Number(n).toLocaleString('es-ES', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} €`;
}