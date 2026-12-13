import { createClientFromRequest } from 'npm:@base44/sdk@0.8.25';
import { verifySessionToken, hashPassword, isHashed, verifyPassword } from '../../shared/auth.ts';
import { fgasFieldsFrom } from '../../shared/fgas.ts';

/**
 * Devuelve datos de la empresa usando service role (no requiere sesión Base44 del usuario).
 * Valida que el técnico exista y esté activo antes de devolver datos.
 * TODO el dato de clientes/edificios/equipos/incidencias/revisiones se filtra
 * por la empresa (company_id) del técnico que hace la petición.
 */
Deno.serve(async (req) => {
  try {
    const base44 = createClientFromRequest(req);

    const body = await req.json();
    const { technician_email, entity } = body;

    if (!technician_email) {
      return Response.json({ error: 'technician_email requerido' }, { status: 400 });
    }

    // ── Helper: próxima fecha de control de fugas (Art. 5 Reg. UE 2024/573) ──
    // Replica la lógica de src/lib/fgas-plazos.js para uso backend.
    const calcLeakCheckDate = (tco2eq: number, hasDetector: boolean, hermetic: boolean, baseDate: string): string | null => {
      const t = Number(tco2eq) || 0;
      const umbral = hermetic ? 10 : 5;
      if (t < umbral) return null;
      let baseMonths: number;
      if (t >= 500) baseMonths = 3;
      else if (t >= 50) baseMonths = 6;
      else baseMonths = 12;
      const months = hasDetector ? baseMonths * 2 : baseMonths;
      const base = new Date(baseDate);
      if (isNaN(base.getTime())) return null;
      const next = new Date(base);
      next.setMonth(base.getMonth() + months);
      return next.toISOString().split('T')[0];
    };

    // ── Autenticación del llamante ────────────────────────────────
    // Se exige un token de sesión firmado (técnico/cliente) cuya identidad coincida
    // con el technician_email solicitado, o bien un administrador de la plataforma
    // autenticado con Base44. Sin esto, cualquiera que conociera un email podría
    // acceder a los datos de la empresa.
    const session = body.session_token ? await verifySessionToken(body.session_token) : null;
    let isPlatformAdmin = false;
    if (!session) {
      try {
        const me = await base44.auth.me();
        if (me && me.role === 'admin') isPlatformAdmin = true;
      } catch { /* no autenticado vía Base44 */ }
    }
    if (!session && !isPlatformAdmin) {
      return Response.json({ error: 'No autenticado' }, { status: 401 });
    }
    if (session && (session.email || '').toLowerCase() !== (technician_email || '').toLowerCase()) {
      return Response.json({ error: 'La sesión no coincide con el técnico solicitado' }, { status: 403 });
    }

    // Validar técnico usando service role (no depende de sesión del usuario)
    const techs = await base44.asServiceRole.entities.Technician.filter({ email: technician_email });
    const tech = techs[0];
    if (!tech || tech.status === 'inactive') {
      return Response.json({ error: 'Técnico no encontrado o inactivo' }, { status: 403 });
    }

    // Permisos del técnico (con defaults si no están definidos)
    const permisos = {
      ver_clientes: true, editar_clientes: false,
      ver_edificios: true,
      ver_equipos: true, editar_equipos: false,
      ver_incidencias: true, editar_incidencias: true,
      ver_revisiones: true, editar_revisiones: true,
      ver_horario: true, ver_ausencias: true,
      ver_documentacion: true, ver_contratos: false, ver_scada: false,
      ...(tech.permisos || {}),
    };

    // Visibilidad económica: gerencia, jefe de equipo y administración
    // (o un permiso explícito concedido por el gerente).
    const verEconomia = tech.is_admin === true || (permisos.ver_economia !== undefined
      ? permisos.ver_economia === true
      : (tech.worker_type === 'jefe_equipo' || tech.worker_type === 'administracion'));

    // Los costes de los trabajadores (€/h y mano de obra) son información de gerencia.
    const esGerente = tech.is_admin === true;
    const sinCosteTrabajador = (t: any) => (esGerente ? t : { ...t, coste_hora: 0 });

    // Oculta el balance económico de las obras a quien no debe verlo.
    const sinEconomia = (obra: any) => {
      if (!obra) return obra;
      const out: any = { ...obra };
      if (!verEconomia) {
        out.presupuesto_inicial = 0;
        out.costo_trabajadores = 0;
        out.costo_materiales = 0;
        out.total_facturado = 0;
        out.facturas = [];
      }
      if (!esGerente) out.costo_trabajadores = 0;
      return out;
    };

    // ── Autorizaciones sobre obras ───────────────────────────────
    // Gerencia, jefe de equipo y administración pueden modificar cualquier obra.
    // Un técnico de campo, solo las obras donde está asignado (responsable, equipo
    // de la obra o compartida con él) y los trabajos que tenga asignados.
    const miEmailNorm = (tech.email || '').trim().toLowerCase();
    const esEncargadoObras = tech.is_admin === true
      || tech.worker_type === 'jefe_equipo'
      || tech.worker_type === 'administracion';

    const asignadoAObra = (obra: any) => {
      if (!obra) return false;
      if (obra.responsable_id && obra.responsable_id === tech.id) return true;
      const equipo = Array.isArray(obra.equipo) ? obra.equipo : [];
      if (equipo.some((e: any) => e.technician_id === tech.id || (e.technician_email || '').trim().toLowerCase() === miEmailNorm)) return true;
      const compartida = Array.isArray(obra.shared_with) ? obra.shared_with : [];
      return compartida.includes(tech.id);
    };

    const puedeEditarObra = (obra: any) => !!obra && (esEncargadoObras || asignadoAObra(obra));

    const sinPermisoObra = () => Response.json(
      { error: 'Solo el equipo asignado a la obra puede modificarla', no_permission: true },
      { status: 403 },
    );

    const loadObra = async (obraId: string) => {
      if (!obraId) return null;
      const found = (await base44.asServiceRole.entities.Obra.filter({ id: obraId }))[0];
      return found && found.company_id === tech.company_id ? found : null;
    };

    // Sincroniza el flag en_obras del edificio según sus obras activas.
    // Si el edificio tiene alguna obra no finalizada (activa/pausada/presupuestada),
    // se marca en obras; si todas están finalizadas (o no tiene obras), pasa a mantenimiento.
    const syncBuildingEnObras = async (buildingId: string) => {
      if (!buildingId) return;
      const linked = await base44.asServiceRole.entities.Obra.filter({ building_id: buildingId, company_id: tech.company_id });
      const hayActiva = linked.some((o: any) => o.estado !== 'finalizada');
      const bList = await base44.asServiceRole.entities.Building.filter({ id: buildingId });
      const b = bList[0];
      if (!b) return;
      const want = hayActiva;
      if ((!!b.en_obras) !== want) {
        await base44.asServiceRole.entities.Building.update(buildingId, { en_obras: want });
      }
    };

    // ── Aislamiento por empresa ──────────────────────────────────
    // IDs de clientes que pertenecen a la empresa del técnico.
    let _companyClientIds = null;
    const getCompanyClientIds = async () => {
      if (_companyClientIds === null) {
        const all = await base44.asServiceRole.entities.Client.list('-created_date');
        _companyClientIds = new Set(
          all.filter(c => c.company_id === tech.company_id).map(c => c.id)
        );
      }
      return _companyClientIds;
    };
    const assertCompanyClient = async (clientId) => {
      if (!clientId) return false;
      const ids = await getCompanyClientIds();
      return ids.has(clientId);
    };

    // Helper para denegar acceso
    const deny = (perm) => Response.json({ error: `Sin permiso: ${perm}`, no_permission: true }, { status: 403 });

    // Identidad del técnico logeado (para sellar el creador en cualquier registro que genere)
    const creatorName = tech.name;
    const creatorEmail = tech.email;
    const creatorId = tech.id;

    // ── Carga masiva (evita múltiples llamadas simultáneas) ──────
    if (entity === 'all') {
      const allClients = permisos.ver_clientes
        ? await base44.asServiceRole.entities.Client.list('-created_date')
        : [];
      const companyClients = allClients.filter(c => c.company_id === tech.company_id);
      const clientIds = new Set(companyClients.map(c => c.id));
      const cid = tech.company_id;

      const fetches = await Promise.all([
        Promise.resolve(companyClients),
        permisos.ver_edificios  ? base44.asServiceRole.entities.Building.list()                        : Promise.resolve([]),
        permisos.ver_equipos    ? base44.asServiceRole.entities.Equipment.list()                       : Promise.resolve([]),
        permisos.ver_incidencias? base44.asServiceRole.entities.Incident.list('-created_date')         : Promise.resolve([]),
        permisos.ver_revisiones ? base44.asServiceRole.entities.ScheduledRevision.list()               : Promise.resolve([]),
        base44.asServiceRole.entities.AppSettings.filter({ setting_key: 'main' }),
        // Trabajadores de la empresa
        base44.asServiceRole.entities.Technician.filter({ company_id: cid }),
        // Entidades con company_id directo
        permisos.ver_horario     ? base44.asServiceRole.entities.RegistroHorario.filter({ company_id: cid }) : Promise.resolve([]),
        permisos.ver_ausencias   ? base44.asServiceRole.entities.Ausencia.filter({ company_id: cid })         : Promise.resolve([]),
        base44.asServiceRole.entities.Obra.filter({ company_id: cid }),
        base44.asServiceRole.entities.AlbaranTrabajo.filter({ company_id: cid }),
        base44.asServiceRole.entities.AlbaranObra.filter({ company_id: cid }),
        permisos.ver_documentacion ? base44.asServiceRole.entities.WorkerDocument.filter({ company_id: cid }) : Promise.resolve([]),
        // Registros ligados a cliente (LD, F-Gas, Instalador)
        base44.asServiceRole.entities.RegistroLD.list(),
        base44.asServiceRole.entities.RegistroFGas.list(),
        base44.asServiceRole.entities.RegistroInstalador.list(),
      ]);
      const companyRec = cid
        ? (await base44.asServiceRole.entities.Company.filter({ company_id: cid }))[0] || null
        : null;
      return Response.json({
        clients:   fetches[0],
        buildings: fetches[1].filter(b => clientIds.has(b.client_id)),
        equipment: fetches[2].filter(e => clientIds.has(e.client_id)),
        incidents: fetches[3].filter(i => clientIds.has(i.client_id)),
        revisions: fetches[4].filter(r => clientIds.has(r.client_id)),
        settings:  fetches[5][0] || null,
        company:   companyRec,
        tech:      tech,
        technicians:         fetches[6].map(sinCosteTrabajador),
        registros_horarios:  fetches[7],
        ausencias:           fetches[8],
        obras:               fetches[9].map(sinEconomia),
        albaranes_trabajo:   fetches[10],
        albaranes_obra:      fetches[11],
        worker_documents:    fetches[12],
        registros_ld:        fetches[13].filter(r => clientIds.has(r.client_id)),
        registros_fgas:      fetches[14].filter(r => clientIds.has(r.client_id)),
        registros_instalador:fetches[15].filter(r => clientIds.has(r.client_id)),
      });
    }

    // ── Operaciones de lectura individuales ───────────────────────
    if (entity === 'technicians') {
      const list = tech.company_id
        ? await base44.asServiceRole.entities.Technician.filter({ company_id: tech.company_id })
        : [];
      return Response.json({ data: list.map(sinCosteTrabajador) });
    }

    if (entity === 'clients') {
      if (!permisos.ver_clientes) return deny('ver_clientes');
      const data = await base44.asServiceRole.entities.Client.filter({ company_id: tech.company_id });
      return Response.json({ data });
    }
    // ── Crear cliente en la empresa (gerente o permiso editar_clientes) ──
    if (entity === 'client_create') {
      if (!tech.is_admin && !permisos.editar_clientes) return deny('editar_clientes');
      const { record } = body;
      if (!record) return Response.json({ error: 'record requerido' }, { status: 400 });
      const data = await base44.asServiceRole.entities.Client.create({
        ...record,
        company_id: tech.company_id,
        status: record.status || 'active',
        created_by_name: record.created_by_name || creatorName,
      });
      // invalidar caché de clientes de empresa
      _companyClientIds = null;
      return Response.json({ data });
    }
    // ── Obtener un cliente por id (dentro de la empresa) ──────────
    if (entity === 'client_get') {
      const { client_id } = body;
      if (!client_id) return Response.json({ data: null });
      if (!(await assertCompanyClient(client_id))) return Response.json({ error: 'Cliente fuera de tu empresa' }, { status: 403 });
      const list = await base44.asServiceRole.entities.Client.filter({ id: client_id });
      return Response.json({ data: list[0] || null });
    }
    // ── Actualizar cliente (gerente o permiso editar_clientes) ────
    if (entity === 'client_update') {
      if (!tech.is_admin && !permisos.editar_clientes) return deny('editar_clientes');
      const { record_id, updates } = body;
      if (!record_id || !updates) return Response.json({ error: 'record_id y updates requeridos' }, { status: 400 });
      if (!(await assertCompanyClient(record_id))) return Response.json({ error: 'Cliente fuera de tu empresa' }, { status: 403 });
      // No permitir cambiar company_id desde el proxy
      const safe = { ...updates };
      delete safe.company_id;
      const data = await base44.asServiceRole.entities.Client.update(record_id, safe);
      return Response.json({ data });
    }

    if (entity === 'buildings') {
      if (!permisos.ver_edificios) return deny('ver_edificios');
      const clientIds = await getCompanyClientIds();
      const all = await base44.asServiceRole.entities.Building.list();
      return Response.json({ data: all.filter(b => clientIds.has(b.client_id)) });
    }
    if (entity === 'equipment') {
      if (!permisos.ver_equipos) return deny('ver_equipos');
      const clientIds = await getCompanyClientIds();
      const all = await base44.asServiceRole.entities.Equipment.list();
      return Response.json({ data: all.filter(e => clientIds.has(e.client_id)) });
    }
    if (entity === 'incidents') {
      if (!permisos.ver_incidencias) return deny('ver_incidencias');
      const clientIds = await getCompanyClientIds();
      const all = await base44.asServiceRole.entities.Incident.list('-created_date');
      return Response.json({ data: all.filter(i => clientIds.has(i.client_id)) });
    }
    if (entity === 'revisions') {
      if (!permisos.ver_revisiones) return deny('ver_revisiones');
      const clientIds = await getCompanyClientIds();
      const all = await base44.asServiceRole.entities.ScheduledRevision.list();
      return Response.json({ data: all.filter(r => clientIds.has(r.client_id)) });
    }
    if (entity === 'contratos') {
      if (!permisos.ver_contratos) return deny('ver_contratos');
      const clientIds = await getCompanyClientIds();
      const all = await base44.asServiceRole.entities.Contrato.list();
      return Response.json({ data: all.filter(c => clientIds.has(c.cliente_id)) });
    }
    if (entity === 'facturas') {
      if (!verEconomia) return deny('ver_economia');
      const clientIds = await getCompanyClientIds();
      const all = await base44.asServiceRole.entities.Factura.list('-fecha', 3000);
      return Response.json({ data: all.filter(f => clientIds.has(f.client_id)) });
    }
    if (entity === 'settings') {
      const settings = await base44.asServiceRole.entities.AppSettings.filter({ setting_key: 'main' });
      return Response.json({ data: settings[0] || null });
    }

    // ── Actualizar configuración (solo gerente) ───────────────────
    if (entity === 'settings_update') {
      if (!tech.is_admin) return deny('admin');
      const { updates } = body;
      if (!updates) return Response.json({ error: 'updates requerido' }, { status: 400 });
      const existing = await base44.asServiceRole.entities.AppSettings.filter({ setting_key: 'main' });
      let saved;
      if (existing[0]?.id) {
        saved = await base44.asServiceRole.entities.AppSettings.update(existing[0].id, updates);
      } else {
        saved = await base44.asServiceRole.entities.AppSettings.create({ ...updates, setting_key: 'main' });
      }
      return Response.json({ data: saved });
    }

    // ── Obras de la empresa ──────────────────────────────────────
    if (entity === 'obras') {
      const data = await base44.asServiceRole.entities.Obra.filter({ company_id: tech.company_id });
      return Response.json({ data: data.map(sinEconomia) });
    }
    if (entity === 'obra_get') {
      const { obra_id } = body;
      if (!obra_id) return Response.json({ data: null });
      const all = await base44.asServiceRole.entities.Obra.filter({ company_id: tech.company_id });
      return Response.json({ data: sinEconomia(all.find(o => o.id === obra_id) || null) });
    }
    if (entity === 'obra_create') {
      const { record } = body;
      if (!record) return Response.json({ error: 'record requerido' }, { status: 400 });
      const data = await base44.asServiceRole.entities.Obra.create({
        ...record,
        company_id: tech.company_id,
        responsable_nombre: record.responsable_nombre || creatorName,
        responsable_id: record.responsable_id || creatorId,
      });
      if (record.building_id) await syncBuildingEnObras(record.building_id);
      return Response.json({ data });
    }
    if (entity === 'obra_update') {
      const { record_id, updates } = body;
      if (!record_id || !updates) return Response.json({ error: 'record_id y updates requeridos' }, { status: 400 });
      const existing = (await base44.asServiceRole.entities.Obra.filter({ id: record_id }))[0];
      if (!existing || existing.company_id !== tech.company_id) return Response.json({ error: 'No encontrada' }, { status: 404 });
      if (!puedeEditarObra(existing)) return sinPermisoObra();
      // Solo gerencia, jefe de equipo y administración reparten el equipo de la obra.
      const safe = { ...updates };
      if (!esEncargadoObras) delete safe.equipo;
      if (!esEncargadoObras) delete safe.responsable_id;
      const data = await base44.asServiceRole.entities.Obra.update(record_id, safe);
      // Si cambió el edificio o el estado, reajusta el flag en_obras del edificio.
      if (safe.building_id || safe.estado) {
        await syncBuildingEnObras(safe.building_id || existing.building_id);
        if (existing.building_id && safe.building_id && safe.building_id !== existing.building_id) {
          await syncBuildingEnObras(existing.building_id);
        }
      }
      return Response.json({ data });
    }
    if (entity === 'obra_delete') {
      const { record_id } = body;
      if (!record_id) return Response.json({ error: 'record_id requerido' }, { status: 400 });
      const existing = (await base44.asServiceRole.entities.Obra.filter({ id: record_id }))[0];
      if (!existing || existing.company_id !== tech.company_id) return Response.json({ error: 'No encontrada' }, { status: 404 });
      if (!esEncargadoObras) return deny('admin');
      // Se eliminan también los trabajos y las observaciones de la obra.
      await base44.asServiceRole.entities.ObraTarea.deleteMany({ obra_id: record_id });
      await base44.asServiceRole.entities.ObraObservacion.deleteMany({ obra_id: record_id });
      await base44.asServiceRole.entities.Obra.delete(record_id);
      if (existing.building_id) await syncBuildingEnObras(existing.building_id);
      return Response.json({ data: true });
    }

    // ── Trabajos (tareas) de una obra ─────────────────────────────
    // Los importes de los trabajos extras solo los ve quien ve economía.
    const sinImporteTarea = (t: any) => (verEconomia ? t : { ...t, precio_hora: 0, importe_extra: 0 });

    if (entity === 'obra_tareas') {
      const { obra_id } = body;
      if (!obra_id) return Response.json({ data: [] });
      const all = await base44.asServiceRole.entities.ObraTarea.filter({ obra_id });
      const data = all.filter((t: any) => t.company_id === tech.company_id);
      return Response.json({ data: data.map(sinImporteTarea) });
    }
    if (entity === 'obra_tarea_create') {
      const { record } = body;
      if (!record) return Response.json({ error: 'record requerido' }, { status: 400 });
      if (!puedeEditarObra(await loadObra(record.obra_id))) return sinPermisoObra();
      if (record.tipo === 'extra' && !verEconomia) return deny('ver_economia');
      const data = await base44.asServiceRole.entities.ObraTarea.create({
        ...record,
        company_id: tech.company_id,
        creado_por: record.creado_por || creatorName,
        creado_por_email: record.creado_por_email || creatorEmail,
      });
      return Response.json({ data });
    }
    if (entity === 'obra_tarea_update') {
      const { record_id, updates } = body;
      if (!record_id || !updates) return Response.json({ error: 'record_id y updates requeridos' }, { status: 400 });
      const existing = (await base44.asServiceRole.entities.ObraTarea.filter({ id: record_id }))[0];
      if (!existing || existing.company_id !== tech.company_id) return Response.json({ error: 'No encontrado' }, { status: 404 });
      // El equipo asignado a la obra o el trabajador al que se le asignó el trabajo.
      const esMiTarea = (existing.asignado_email || '').trim().toLowerCase() === miEmailNorm;
      if (!esMiTarea && !puedeEditarObra(await loadObra(existing.obra_id))) return sinPermisoObra();
      if ((existing.tipo === 'extra' || updates.tipo === 'extra') && !verEconomia) return deny('ver_economia');
      const data = await base44.asServiceRole.entities.ObraTarea.update(record_id, updates);
      return Response.json({ data });
    }
    if (entity === 'obra_tarea_delete') {
      const { record_id } = body;
      if (!record_id) return Response.json({ error: 'record_id requerido' }, { status: 400 });
      const existing = (await base44.asServiceRole.entities.ObraTarea.filter({ id: record_id }))[0];
      if (!existing || existing.company_id !== tech.company_id) return Response.json({ error: 'No encontrado' }, { status: 404 });
      if (!puedeEditarObra(await loadObra(existing.obra_id))) return sinPermisoObra();
      if (existing.tipo === 'extra' && !verEconomia) return deny('ver_economia');
      await base44.asServiceRole.entities.ObraTarea.delete(record_id);
      return Response.json({ data: true });
    }

    // ── Observaciones e incidencias de obra ───────────────────────
    if (entity === 'obra_observaciones') {
      const { obra_id } = body;
      if (!obra_id) return Response.json({ data: [] });
      const all = await base44.asServiceRole.entities.ObraObservacion.filter({ obra_id });
      const data = all.filter((o: any) => o.company_id === tech.company_id);
      data.sort((a: any, b: any) => (b.fecha || '').localeCompare(a.fecha || ''));
      return Response.json({ data });
    }
    if (entity === 'obra_observacion_create') {
      const { record } = body;
      if (!record) return Response.json({ error: 'record requerido' }, { status: 400 });
      if (!puedeEditarObra(await loadObra(record.obra_id))) return sinPermisoObra();
      const data = await base44.asServiceRole.entities.ObraObservacion.create({
        ...record,
        company_id: tech.company_id,
        registrado_por: record.registrado_por || creatorName,
        registrado_por_email: record.registrado_por_email || creatorEmail,
      });
      return Response.json({ data });
    }
    if (entity === 'obra_observacion_update') {
      const { record_id, updates } = body;
      if (!record_id || !updates) return Response.json({ error: 'record_id y updates requeridos' }, { status: 400 });
      const existing = (await base44.asServiceRole.entities.ObraObservacion.filter({ id: record_id }))[0];
      if (!existing || existing.company_id !== tech.company_id) return Response.json({ error: 'No encontrado' }, { status: 404 });
      // El equipo asignado a la obra o quien registró la observación.
      const esMiaObs = (existing.registrado_por_email || '').trim().toLowerCase() === miEmailNorm;
      if (!esMiaObs && !puedeEditarObra(await loadObra(existing.obra_id))) return sinPermisoObra();
      const data = await base44.asServiceRole.entities.ObraObservacion.update(record_id, updates);
      return Response.json({ data });
    }
    if (entity === 'obra_observacion_delete') {
      const { record_id } = body;
      if (!record_id) return Response.json({ error: 'record_id requerido' }, { status: 400 });
      const existing = (await base44.asServiceRole.entities.ObraObservacion.filter({ id: record_id }))[0];
      if (!existing || existing.company_id !== tech.company_id) return Response.json({ error: 'No encontrado' }, { status: 404 });
      if (!puedeEditarObra(await loadObra(existing.obra_id))) return sinPermisoObra();
      await base44.asServiceRole.entities.ObraObservacion.delete(record_id);
      return Response.json({ data: true });
    }
    // ── Crear albarán de obra ─────────────────────────────────────
    if (entity === 'albaran_obra_create') {
      const { record } = body;
      if (!record) return Response.json({ error: 'record requerido' }, { status: 400 });
      const data = await base44.asServiceRole.entities.AlbaranObra.create({
        ...record,
        tecnico_nombre: record.tecnico_nombre || creatorName,
        tecnico_email: record.tecnico_email || creatorEmail,
        company_id: tech.company_id,
      });
      return Response.json({ data });
    }
    // ── Albaranes de obra por obra_id ──────────────────────────────
    if (entity === 'albaran_obra_by_obra') {
      const { obra_id } = body;
      if (!obra_id) return Response.json({ data: [] });
      const all = await base44.asServiceRole.entities.AlbaranObra.filter({ company_id: tech.company_id });
      return Response.json({ data: all.filter(a => a.obra_id === obra_id) });
    }
    // ── Actualizar albarán de obra (firmar, etc.) ─────────────────
    if (entity === 'albaran_obra_update') {
      const { record_id, updates } = body;
      if (!record_id || !updates) return Response.json({ error: 'record_id y updates requeridos' }, { status: 400 });
      const existing = (await base44.asServiceRole.entities.AlbaranObra.filter({ id: record_id }))[0];
      if (!existing || existing.company_id !== tech.company_id) return Response.json({ error: 'No encontrado' }, { status: 404 });
      const data = await base44.asServiceRole.entities.AlbaranObra.update(record_id, updates);
      return Response.json({ data });
    }
    // ── Actualizar edificio (solo gerente / con permiso de edición) ─
    if (entity === 'building_update') {
      if (!tech.is_admin && !permisos.editar_clientes && !permisos.editar_equipos) return deny('editar_edificios');
      const { record_id, updates } = body;
      if (!record_id || !updates) return Response.json({ error: 'record_id y updates requeridos' }, { status: 400 });
      const existing = (await base44.asServiceRole.entities.Building.filter({ id: record_id }))[0];
      if (!existing) return Response.json({ error: 'Edificio no encontrado' }, { status: 404 });
      if (!(await assertCompanyClient(existing.client_id))) return Response.json({ error: 'Edificio fuera de tu empresa' }, { status: 403 });
      if (updates.client_id && !(await assertCompanyClient(updates.client_id))) {
        return Response.json({ error: 'Cliente destino fuera de tu empresa' }, { status: 403 });
      }
      const data = await base44.asServiceRole.entities.Building.update(record_id, updates);
      return Response.json({ data });
    }
    if (entity === 'building_create') {
      const { record } = body;
      if (!record || !record.client_id) return Response.json({ error: 'record y client_id requeridos' }, { status: 400 });
      const allowed = await assertCompanyClient(record.client_id);
      if (!allowed) return Response.json({ error: 'Cliente fuera de tu empresa' }, { status: 403 });
      const data = await base44.asServiceRole.entities.Building.create({
        ...record,
        status: record.status || 'active',
        created_by_name: record.created_by_name || creatorName,
      });
      return Response.json({ data });
    }

    // ── Albaranes de trabajo (gestión comercial) ──────────────────
    if (entity === 'albaran_trabajo_list') {
      const data = await base44.asServiceRole.entities.AlbaranTrabajo.filter({ company_id: tech.company_id });
      return Response.json({ data });
    }
    if (entity === 'albaran_trabajo_by_obra') {
      const { obra_id } = body;
      if (!obra_id) return Response.json({ data: [] });
      const all = await base44.asServiceRole.entities.AlbaranTrabajo.filter({ company_id: tech.company_id });
      return Response.json({ data: all.filter(a => a.obra_id === obra_id) });
    }
    if (entity === 'albaran_trabajo_create') {
      const { record } = body;
      if (!record) return Response.json({ error: 'record requerido' }, { status: 400 });
      const data = await base44.asServiceRole.entities.AlbaranTrabajo.create({
        ...record,
        tecnico_nombre: record.tecnico_nombre || creatorName,
        tecnico_email: record.tecnico_email || creatorEmail,
        company_id: tech.company_id,
      });
      return Response.json({ data });
    }
    if (entity === 'albaran_trabajo_update') {
      const { record_id, updates } = body;
      if (!record_id || !updates) return Response.json({ error: 'record_id y updates requeridos' }, { status: 400 });
      const existing = (await base44.asServiceRole.entities.AlbaranTrabajo.filter({ id: record_id }))[0];
      if (!existing || existing.company_id !== tech.company_id) return Response.json({ error: 'No encontrado' }, { status: 404 });
      const data = await base44.asServiceRole.entities.AlbaranTrabajo.update(record_id, updates);
      return Response.json({ data });
    }
    if (entity === 'albaran_trabajo_delete') {
      const { record_id } = body;
      if (!record_id) return Response.json({ error: 'record_id requerido' }, { status: 400 });
      const existing = (await base44.asServiceRole.entities.AlbaranTrabajo.filter({ id: record_id }))[0];
      if (!existing || existing.company_id !== tech.company_id) return Response.json({ error: 'No encontrado' }, { status: 404 });
      await base44.asServiceRole.entities.AlbaranTrabajo.delete(record_id);
      return Response.json({ data: true });
    }

    // ── Partes de trabajo (horas del equipo por cliente / obra) ───
    // Oculta el coste a quien no debe verlo (técnicos de campo).
    const sinCoste = (p: any) => (esGerente ? p : { ...p, coste_hora: 0, coste_total: 0 });

    if (entity === 'partes_list') {
      const { desde, hasta } = body;
      const all = await base44.asServiceRole.entities.ParteTrabajo.filter({ company_id: tech.company_id });
      const miEmail = (tech.email || '').trim().toLowerCase();
      const veTodos = tech.is_admin === true || tech.worker_type === 'jefe_equipo' || tech.worker_type === 'administracion';
      let data = veTodos
        ? all
        : all.filter((p: any) => (p.technician_email || '').trim().toLowerCase() === miEmail);
      if (desde && hasta) data = data.filter((p: any) => p.fecha >= desde && p.fecha <= hasta);
      data = data.sort((a: any, b: any) => (b.fecha || '').localeCompare(a.fecha || ''));
      return Response.json({ data: data.map(sinCoste) });
    }

    if (entity === 'partes_by_obra') {
      const { obra_id } = body;
      if (!obra_id) return Response.json({ data: [] });
      const all = await base44.asServiceRole.entities.ParteTrabajo.filter({ obra_id });
      const data = all.filter((p: any) => p.company_id === tech.company_id);
      return Response.json({ data: data.map(sinCoste) });
    }

    if (entity === 'parte_create' || entity === 'parte_update') {
      const { record, record_id, target_email } = body;
      if (!record) return Response.json({ error: 'record requerido' }, { status: 400 });
      const isUpdate = entity === 'parte_update';
      let existing: any = null;
      if (isUpdate) {
        if (!record_id) return Response.json({ error: 'record_id requerido' }, { status: 400 });
        existing = (await base44.asServiceRole.entities.ParteTrabajo.filter({ id: record_id }))[0];
        if (!existing || existing.company_id !== tech.company_id) {
          return Response.json({ error: 'Parte no encontrado' }, { status: 404 });
        }
        const soyDueno = (existing.technician_email || '').trim().toLowerCase() === (tech.email || '').trim().toLowerCase();
        if (!soyDueno && !tech.is_admin) return deny('admin');
      }

      // Trabajador al que se imputan las horas: el propio, o el indicado por el gerente.
      const emailDestino = (target_email || (isUpdate ? existing.technician_email : tech.email) || '').trim();
      const esPropio = emailDestino.toLowerCase() === (tech.email || '').trim().toLowerCase();
      if (!esPropio && !tech.is_admin) return deny('admin');
      if (!emailDestino) return Response.json({ error: 'Falta el trabajador del parte' }, { status: 400 });

      const destTechs = await base44.asServiceRole.entities.Technician.filter({ email: emailDestino });
      const dest = destTechs[0];
      if (!dest || dest.company_id !== tech.company_id) {
        return Response.json({ error: 'El trabajador no pertenece a tu empresa' }, { status: 403 });
      }
      if (!(await assertCompanyClient(record.client_id))) {
        return Response.json({ error: 'El cliente no pertenece a tu empresa' }, { status: 403 });
      }

      const horas = Number(record.horas) || 0;
      const costeHora = Number(dest.coste_hora) || 0;
      const payload: any = {
        ...record,
        numero: record.numero || existing?.numero || `PT-${Date.now().toString().slice(-6)}`,
        horas,
        technician_id: dest.id,
        technician_name: dest.name,
        technician_email: dest.email,
        company_id: tech.company_id,
        coste_hora: costeHora,
        coste_total: Math.round(horas * costeHora * 100) / 100,
        created_by_name: existing?.created_by_name || creatorName,
      };
      delete payload.id;
      const data = isUpdate
        ? await base44.asServiceRole.entities.ParteTrabajo.update(record_id, payload)
        : await base44.asServiceRole.entities.ParteTrabajo.create(payload);
      return Response.json({ data });
    }

    if (entity === 'parte_delete') {
      const { record_id } = body;
      if (!record_id) return Response.json({ error: 'record_id requerido' }, { status: 400 });
      const rec = (await base44.asServiceRole.entities.ParteTrabajo.filter({ id: record_id }))[0];
      if (!rec || rec.company_id !== tech.company_id) return Response.json({ error: 'No encontrado' }, { status: 404 });
      const soyDueno = (rec.technician_email || '').trim().toLowerCase() === (tech.email || '').trim().toLowerCase();
      if (!soyDueno && !tech.is_admin) return deny('admin');
      await base44.asServiceRole.entities.ParteTrabajo.delete(record_id);
      return Response.json({ data: true });
    }

    // ── Libro de Registro de Gases Fluorados (RD 115/2017) ────────
    if (entity === 'fgas_list') {
      const all = await base44.asServiceRole.entities.RegistroFGas.list('-fecha_intervencion');
      const companyIds = await getCompanyClientIds();
      const data = all.filter(r => (r.client_id && companyIds.has(r.client_id)) || r.company_id === tech.company_id);
      return Response.json({ data });
    }
    if (entity === 'fgas_create') {
      const { record } = body;
      if (!record) return Response.json({ error: 'record requerido' }, { status: 400 });
      const data = await base44.asServiceRole.entities.RegistroFGas.create({
        ...record,
        tecnico_nombre: record.tecnico_nombre || creatorName,
        company_id: tech.company_id,
      });
      // Recalcular next_leak_check_date del equipo (salvo fijación manual)
      if (record.equipment_id) {
        const eqList = await base44.asServiceRole.entities.Equipment.filter({ id: record.equipment_id });
        const eq = eqList[0];
        if (eq && !(eq as any).leak_check_date_manual) {
          const tco2 = Number((data as any).co2_equivalent_tons) || Number(eq.co2_equivalent_tons) || 0;
          const baseDate = (data as any).fecha_intervencion || (eq as any).registration_date;
          const proxima = calcLeakCheckDate(tco2, !!(eq as any).has_leak_detection_system, !!(eq as any).is_hermetically_sealed, baseDate);
          if (proxima) {
            await base44.asServiceRole.entities.Equipment.update(record.equipment_id, {
              next_leak_check_date: proxima,
              co2_equivalent_tons: tco2,
              gwp: (data as any).gwp ?? (eq as any).gwp,
            });
          }
        }
      }
      return Response.json({ data });
    }
    if (entity === 'fgas_update') {
      const { record_id, updates } = body;
      if (!record_id || !updates) return Response.json({ error: 'record_id y updates requeridos' }, { status: 400 });
      const data = await base44.asServiceRole.entities.RegistroFGas.update(record_id, updates);
      // Recalcular next_leak_check_date del equipo tras edición
      const recList = await base44.asServiceRole.entities.RegistroFGas.filter({ id: record_id });
      const rec = recList[0];
      if (rec?.equipment_id) {
        const eqList = await base44.asServiceRole.entities.Equipment.filter({ id: rec.equipment_id });
        const eq = eqList[0];
        if (eq && !(eq as any).leak_check_date_manual) {
          const tco2 = Number(rec.co2_equivalent_tons) || Number(eq.co2_equivalent_tons) || 0;
          const baseDate = rec.fecha_intervencion || (eq as any).registration_date;
          const proxima = calcLeakCheckDate(tco2, !!(eq as any).has_leak_detection_system, !!(eq as any).is_hermetically_sealed, baseDate);
          if (proxima) {
            await base44.asServiceRole.entities.Equipment.update(rec.equipment_id, {
              next_leak_check_date: proxima,
              co2_equivalent_tons: tco2,
              gwp: rec.gwp ?? (eq as any).gwp,
            });
          }
        }
      }
      return Response.json({ data });
    }
    if (entity === 'fgas_delete') {
      const { record_id } = body;
      if (!record_id) return Response.json({ error: 'record_id requerido' }, { status: 400 });
      await base44.asServiceRole.entities.RegistroFGas.delete(record_id);
      return Response.json({ data: true });
    }

    // ── Inspecciones REP (Reglamento de Equipos a Presión, RD 809/2021) ──
    if (entity === 'rep_list') {
      const { building_id } = body;
      if (!building_id) return Response.json({ error: 'building_id requerido' }, { status: 400 });
      const clientIds = await getCompanyClientIds();
      const all = await base44.asServiceRole.entities.InspeccionREP.filter({ building_id }, '-fecha_inspeccion');
      const data = all.filter((r: any) => (r.client_id && clientIds.has(r.client_id)) || r.company_id === tech.company_id);
      return Response.json({ data });
    }

    if (entity === 'rep_create' || entity === 'rep_update') {
      const { record, record_id, filename, file_base64, content_type } = body;
      if (!record) return Response.json({ error: 'record requerido' }, { status: 400 });
      const isUpdate = entity === 'rep_update';
      if (!record.equipment_id) return Response.json({ error: 'equipment_id requerido' }, { status: 400 });

      const eqList = await base44.asServiceRole.entities.Equipment.filter({ id: record.equipment_id });
      const equipo = eqList[0];
      if (!equipo || !(await assertCompanyClient(equipo.client_id))) return deny('equipos');

      let acta: any = {};
      if (file_base64 && filename) {
        const bin = atob(file_base64);
        const bytes = new Uint8Array(bin.length);
        for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
        const file = new File([bytes], filename, { type: content_type || 'application/octet-stream' });
        const up = await base44.asServiceRole.integrations.Core.UploadPrivateFile({ file });
        acta = { acta_url: up.file_uri, acta_nombre: filename };
      }

      const payload: any = {
        ...record,
        client_id: record.client_id || equipo.client_id,
        building_id: record.building_id || equipo.building_id,
        company_id: tech.company_id,
        registrado_por: record.registrado_por || creatorName,
        ...acta,
      };
      delete payload.id;

      const data = isUpdate
        ? await base44.asServiceRole.entities.InspeccionREP.update(record_id || record.id, payload)
        : await base44.asServiceRole.entities.InspeccionREP.create(payload);
      return Response.json({ data });
    }

    if (entity === 'rep_delete') {
      const { record_id } = body;
      if (!record_id) return Response.json({ error: 'record_id requerido' }, { status: 400 });
      const insp = (await base44.asServiceRole.entities.InspeccionREP.filter({ id: record_id }))[0];
      if (!insp) return Response.json({ error: 'No encontrado' }, { status: 404 });
      const clientIds = await getCompanyClientIds();
      if (!((insp.client_id && clientIds.has(insp.client_id)) || insp.company_id === tech.company_id)) {
        return deny('equipos');
      }
      await base44.asServiceRole.entities.InspeccionREP.delete(record_id);
      return Response.json({ data: true });
    }

    if (entity === 'rep_url') {
      const { record_id } = body;
      if (!record_id) return Response.json({ error: 'record_id requerido' }, { status: 400 });
      const insp = (await base44.asServiceRole.entities.InspeccionREP.filter({ id: record_id }))[0];
      if (!insp || !insp.acta_url) return Response.json({ error: 'No encontrado' }, { status: 404 });
      const clientIds = await getCompanyClientIds();
      if (!((insp.client_id && clientIds.has(insp.client_id)) || insp.company_id === tech.company_id)) {
        return deny('equipos');
      }
      const signed = await base44.asServiceRole.integrations.Core.CreateFileSignedUrl({
        file_uri: insp.acta_url, expires_in: 600,
      });
      return Response.json({ data: signed.signed_url });
    }

    // ── Documentación del edificio (libros anuales + archivos aportados) ──
    if (entity === 'building_documents') {
      const { building_id } = body;
      if (!building_id) return Response.json({ error: 'building_id requerido' }, { status: 400 });
      const clientIds = await getCompanyClientIds();
      const all = await base44.asServiceRole.entities.BuildingDocument.filter({ building_id });
      const data = all.filter((d: any) => (d.client_id && clientIds.has(d.client_id)) || d.company_id === tech.company_id);
      return Response.json({ data });
    }

    if (entity === 'building_document_create') {
      const { record } = body;
      if (!record || !record.building_id) return Response.json({ error: 'record requerido' }, { status: 400 });
      const bList = await base44.asServiceRole.entities.Building.filter({ id: record.building_id });
      const building = bList[0];
      if (!building || !(await assertCompanyClient(building.client_id))) return deny('edificios');
      const data = await base44.asServiceRole.entities.BuildingDocument.create({
        ...record,
        company_id: record.company_id || tech.company_id,
        generated_by_name: record.generated_by_name || creatorName,
      });
      return Response.json({ data });
    }

    if (entity === 'building_document_upload') {
      const { building_id, filename, file_base64, content_type, record } = body;
      if (!building_id || !filename || !file_base64) {
        return Response.json({ error: 'building_id, filename y file_base64 requeridos' }, { status: 400 });
      }
      const bList = await base44.asServiceRole.entities.Building.filter({ id: building_id });
      const building = bList[0];
      if (!building || !(await assertCompanyClient(building.client_id))) return deny('edificios');

      const bin = atob(file_base64);
      const bytes = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
      const file = new File([bytes], filename, { type: content_type || 'application/octet-stream' });
      const up = await base44.asServiceRole.integrations.Core.UploadPrivateFile({ file });

      const data = await base44.asServiceRole.entities.BuildingDocument.create({
        ...(record || {}),
        building_id,
        client_id: building.client_id,
        file_uri: up.file_uri,
        nombre_original: filename,
        company_id: (record && record.company_id) || tech.company_id,
        generated_by_name: (record && record.generated_by_name) || creatorName,
      });
      return Response.json({ data });
    }

    if (entity === 'building_document_url') {
      const { record_id } = body;
      if (!record_id) return Response.json({ error: 'record_id requerido' }, { status: 400 });
      const doc = (await base44.asServiceRole.entities.BuildingDocument.filter({ id: record_id }))[0];
      if (!doc || !doc.file_uri) return Response.json({ error: 'No encontrado' }, { status: 404 });
      const clientIds = await getCompanyClientIds();
      if (!((doc.client_id && clientIds.has(doc.client_id)) || doc.company_id === tech.company_id)) {
        return deny('edificios');
      }
      const signed = await base44.asServiceRole.integrations.Core.CreateFileSignedUrl({
        file_uri: doc.file_uri, expires_in: 600,
      });
      return Response.json({ data: signed.signed_url });
    }

    if (entity === 'building_document_delete') {
      const { record_id } = body;
      if (!record_id) return Response.json({ error: 'record_id requerido' }, { status: 400 });
      const doc = (await base44.asServiceRole.entities.BuildingDocument.filter({ id: record_id }))[0];
      if (!doc) return Response.json({ error: 'No encontrado' }, { status: 404 });
      const clientIds = await getCompanyClientIds();
      if (!((doc.client_id && clientIds.has(doc.client_id)) || doc.company_id === tech.company_id)) {
        return deny('edificios');
      }
      await base44.asServiceRole.entities.BuildingDocument.delete(record_id);
      return Response.json({ data: true });
    }

    // ── Registros auxiliares para los libros anuales del edificio ──
    if (entity === 'building_year_records') {
      const { desde, hasta } = body;
      if (!desde || !hasta) return Response.json({ error: 'desde y hasta requeridos' }, { status: 400 });
      const clientIds = await getCompanyClientIds();
      const deEmpresa = (r: any) => (r.client_id && clientIds.has(r.client_id)) || r.company_id === tech.company_id;
      const enRango = (f: any) => !!f && String(f).slice(0, 10) >= desde && String(f).slice(0, 10) < hasta;

      const [fgas, ld, inst] = await Promise.all([
        base44.asServiceRole.entities.RegistroFGas.list('-fecha_intervencion'),
        base44.asServiceRole.entities.RegistroLD.list('-fecha'),
        base44.asServiceRole.entities.RegistroInstalador.list('-fecha_intervencion'),
      ]);
      return Response.json({ data: {
        fgas: fgas.filter((r: any) => deEmpresa(r) && enRango(r.fecha_intervencion)),
        ld: ld.filter((r: any) => deEmpresa(r) && enRango(r.fecha)),
        instalador: inst.filter((r: any) => deEmpresa(r) && enRango(r.fecha_intervencion)),
      } });
    }

    // ── Datos del propio técnico (auto-servicio) ──────────────────
    if (entity === 'me') {
      return Response.json({ data: tech });
    }

    // ── Datos de la empresa del técnico ─────────────────────────
    if (entity === 'company') {
      if (!tech.company_id) return Response.json({ data: null });
      const rec = (await base44.asServiceRole.entities.Company.filter({ company_id: tech.company_id }))[0] || null;
      return Response.json({ data: rec });
    }

    // ── Actualizar / crear datos de la empresa (solo admin) ─────
    if (entity === 'company_update') {
      if (!tech.is_admin) return deny('admin');
      const { record } = body;
      if (!record) return Response.json({ error: 'record requerido' }, { status: 400 });
      const existing = tech.company_id
        ? (await base44.asServiceRole.entities.Company.filter({ company_id: tech.company_id }))[0]
        : null;
      const payload = {
        ...record,
        company_id: tech.company_id,
        status: record.status || 'active',
      };
      let data;
      if (existing) {
        data = await base44.asServiceRole.entities.Company.update(existing.id, payload);
      } else {
        data = await base44.asServiceRole.entities.Company.create(payload);
      }
      // Sincronizar el nombre de empresa en los técnicos de la empresa
      if (record.name) {
        const companyTechs = await base44.asServiceRole.entities.Technician.filter({ company_id: tech.company_id });
        for (const ct of companyTechs) {
          if (ct.company_name !== record.name) {
            await base44.asServiceRole.entities.Technician.update(ct.id, { company_name: record.name });
          }
        }
      }
      return Response.json({ data });
    }

    // ── Actualizar mi propio perfil (auto-servicio del gerente/técnico) ─
    if (entity === 'me_update') {
      const { updates } = body;
      if (!updates) return Response.json({ error: 'updates requerido' }, { status: 400 });
      // No permitir cambiar company_id, is_admin, email desde el proxy de auto-servicio
      const safe = { ...updates };
      delete safe.company_id;
      delete safe.company_name;
      delete safe.is_admin;
      delete safe.email;
      delete safe.user_email;
      if (safe.portal_password && !isHashed(safe.portal_password)) {
        safe.portal_password = await hashPassword(safe.portal_password);
      }
      const data = await base44.asServiceRole.entities.Technician.update(tech.id, safe);
      return Response.json({ data });
    }

    // ── Cambiar mi propia contraseña (verifica la actual) ────────
    if (entity === 'me_password') {
      const { current_password, new_password } = body;
      if (!current_password || !new_password) return Response.json({ error: 'current_password y new_password requeridos' }, { status: 400 });
      if (new_password.length < 4) return Response.json({ error: 'La nueva contraseña debe tener al menos 4 caracteres' }, { status: 400 });
      const ok = await verifyPassword(current_password, tech.portal_password || '');
      if (!ok) return Response.json({ error: 'La contraseña actual no es correcta' }, { status: 403 });
      const hashed = await hashPassword(new_password);
      const data = await base44.asServiceRole.entities.Technician.update(tech.id, { portal_password: hashed });
      return Response.json({ data });
    }

    // ── Ausencias propias del trabajador (auto-servicio) ────────
    // Devuelve todas sus solicitudes (pendientes, aprobadas y rechazadas)
    // para que pueda consultar sus vacaciones solicitadas y los días restantes.
    if (entity === 'ausencias_propias') {
      const data = await base44.asServiceRole.entities.Ausencia.filter({ technician_email: tech.email });
      return Response.json({ data });
    }

    // ── Ausencias pendientes del técnico ────────────────────────
    if (entity === 'ausencias_pendientes') {
      const data = await base44.asServiceRole.entities.Ausencia.filter({ technician_email, estado: 'pendiente' });
      return Response.json({ data });
    }

    // ── Ausencias (auto-servicio): el propio trabajador solicita su ausencia ──
    // Cualquier trabajador autenticado puede crear su propia solicitud (queda
    // pendiente de aprobación), sellada con su identidad real de la empresa.
    if (entity === 'ausencia_self_create') {
      const { record } = body;
      if (!record) return Response.json({ error: 'record requerido' }, { status: 400 });
      if (!record.tipo || !record.fecha_inicio || !record.fecha_fin) {
        return Response.json({ error: 'tipo, fecha_inicio y fecha_fin requeridos' }, { status: 400 });
      }
      const data = await base44.asServiceRole.entities.Ausencia.create({
        technician_email: tech.email,
        technician_name: creatorName,
        technician_id: creatorId,
        company_id: tech.company_id,
        tipo: record.tipo,
        fecha_inicio: record.fecha_inicio,
        fecha_fin: record.fecha_fin,
        dias_totales: record.dias_totales,
        ...(Array.isArray(record.dias_solicitados) ? { dias_solicitados: record.dias_solicitados } : {}),
        estado: 'pendiente',
        ...(record.motivo ? { motivo: record.motivo } : {}),
      });
      return Response.json({ data });
    }

    // ── Ausencias (admin): justificar una incidencia (p.ej. vacaciones no solicitadas) ──
    if (entity === 'ausencia_create') {
      if (!tech.is_admin) return deny('admin');
      const { target_email, record } = body;
      if (!target_email || !record) return Response.json({ error: 'target_email y record requeridos' }, { status: 400 });
      if (!record.fecha_inicio || !record.tipo) return Response.json({ error: 'tipo y fecha_inicio requeridos' }, { status: 400 });
      const targetTechs = await base44.asServiceRole.entities.Technician.filter({ email: target_email });
      const target = targetTechs[0];
      if (!target || target.company_id !== tech.company_id) {
        return Response.json({ error: 'El trabajador no pertenece a tu empresa' }, { status: 403 });
      }
      const data = await base44.asServiceRole.entities.Ausencia.create({
        ...record,
        technician_email: target.email,
        technician_name: target.name,
        technician_id: target.id,
        company_id: tech.company_id,
      });
      return Response.json({ data });
    }

    // ── Fichaje: leer registros del mes ─────────────────────────
    if (entity === 'registro_horario_mes') {
      const { mes } = body; // formato 'yyyy-MM'
      if (!mes) return Response.json({ error: 'mes requerido' }, { status: 400 });
      const all = await base44.asServiceRole.entities.RegistroHorario.filter({ technician_email });
      const data = all.filter(r => r.fecha?.startsWith(mes));
      return Response.json({ data });
    }

    // ── Fichaje: leer registro de hoy ────────────────────────────
    if (entity === 'registro_horario_get') {
      const { fecha } = body;
      if (!fecha) return Response.json({ error: 'fecha requerida' }, { status: 400 });
      const results = await base44.asServiceRole.entities.RegistroHorario.filter({ technician_email, fecha });
      return Response.json({ data: results[0] || null });
    }

    // ── Fichaje: crear registro ──────────────────────────────────
    if (entity === 'registro_horario_create') {
      const { record } = body;
      if (!record) return Response.json({ error: 'record requerido' }, { status: 400 });
      const data = await base44.asServiceRole.entities.RegistroHorario.create({
        technician_name: creatorName,
        technician_id: creatorId,
        ...record,
      });
      return Response.json({ data });
    }

    // ── Fichaje (auto-servicio): registrar jornada atrasada propia ──
    // Permite a cualquier trabajador dar de alta su propia jornada olvidada
    // (sin requerir admin), sellando el historial por trazabilidad legal.
    if (entity === 'registro_horario_self_create') {
      const { record, motivo } = body;
      if (!record) return Response.json({ error: 'record requerido' }, { status: 400 });
      if (!record.fecha || !record.hora_entrada) return Response.json({ error: 'fecha y hora_entrada requeridos' }, { status: 400 });
      if (!motivo || !motivo.trim()) return Response.json({ error: 'El motivo es obligatorio (trazabilidad legal)' }, { status: 400 });
      // No duplicar: si ya existe un registro para esa fecha+técnico, rechazar
      const existing = await base44.asServiceRole.entities.RegistroHorario.filter({ technician_email: tech.email, fecha: record.fecha });
      if (existing[0]) {
        return Response.json({ error: 'Ya existe un registro para esa fecha. Edita el registro existente en su lugar.' }, { status: 400 });
      }
      const historialEntry = {
        fecha_mod: new Date().toISOString(),
        usuario: creatorName,
        campo: 'registro_atrasado',
        valor_anterior: '',
        valor_nuevo: record.fecha,
        motivo: motivo || 'Registro atrasado por el trabajador',
      };
      const data = await base44.asServiceRole.entities.RegistroHorario.create({
        technician_email: tech.email,
        technician_name: creatorName,
        technician_id: creatorId,
        company_id: tech.company_id,
        fecha: record.fecha,
        hora_entrada: record.hora_entrada,
        hora_salida: record.hora_salida || '',
        tipo_jornada: record.tipo_jornada || 'normal',
        notas: record.notas || '',
        pausas: [],
        intervalos: [{ entrada: record.hora_entrada, salida: record.hora_salida || null }],
        historial_modificaciones: [historialEntry],
        ...(record.hora_salida && { finalizada: true }),
        ...(record.horas_normales !== undefined && {
          horas_normales: record.horas_normales,
          horas_extra: record.horas_extra,
          horas_efectivas: record.horas_efectivas,
          horas_trabajadas: record.horas_trabajadas,
          minutos_pausa: record.minutos_pausa || 0,
        }),
      });
      return Response.json({ data });
    }

    // ── Fichaje: actualizar registro ─────────────────────────────
    if (entity === 'registro_horario_update') {
      const { record_id, updates } = body;
      if (!record_id || !updates) return Response.json({ error: 'record_id y updates requeridos' }, { status: 400 });
      const data = await base44.asServiceRole.entities.RegistroHorario.update(record_id, updates);
      return Response.json({ data });
    }

    // ── Fichaje (admin): listar registros de la empresa en un rango ──
    if (entity === 'registro_horario_admin_list') {
      if (!tech.is_admin) return deny('admin');
      const { start, end } = body;
      const all = await base44.asServiceRole.entities.RegistroHorario.list('-fecha', 5000);
      const companyTechs = await base44.asServiceRole.entities.Technician.filter({ company_id: tech.company_id });
      const companyEmails = new Set(companyTechs.map(t => (t.email || '').trim().toLowerCase()));
      let data = all.filter(r => companyEmails.has((r.technician_email || '').trim().toLowerCase()));
      if (start && end) data = data.filter(r => r.fecha >= start && r.fecha <= end);
      return Response.json({ data });
    }

    // ── Fichaje (admin): crear registro atrasado para un trabajador ──
    if (entity === 'registro_horario_admin_create') {
      if (!tech.is_admin) return deny('admin');
      const { target_email, record, motivo } = body;
      if (!target_email || !record) return Response.json({ error: 'target_email y record requeridos' }, { status: 400 });
      if (!record.fecha || !record.hora_entrada) return Response.json({ error: 'fecha y hora_entrada requeridos' }, { status: 400 });
      const targetTechs = await base44.asServiceRole.entities.Technician.filter({ email: target_email });
      const target = targetTechs[0];
      if (!target || target.company_id !== tech.company_id) {
        return Response.json({ error: 'El trabajador no pertenece a tu empresa' }, { status: 403 });
      }
      // No duplicar: si ya existe un registro para esa fecha+técnico, rechazar
      const existing = await base44.asServiceRole.entities.RegistroHorario.filter({ technician_email: target.email, fecha: record.fecha });
      if (existing[0]) {
        return Response.json({ error: 'Ya existe un registro para esa fecha. Usa editar en su lugar.' }, { status: 400 });
      }
      const historialEntry = {
        fecha_mod: new Date().toISOString(),
        usuario: creatorName,
        campo: 'registro_atrasado',
        valor_anterior: '',
        valor_nuevo: record.fecha,
        motivo: motivo || 'Registro atrasado por el administrador',
      };
      const data = await base44.asServiceRole.entities.RegistroHorario.create({
        technician_email: target.email,
        technician_name: target.name,
        technician_id: target.id,
        company_id: target.company_id,
        fecha: record.fecha,
        hora_entrada: record.hora_entrada,
        hora_salida: record.hora_salida || '',
        tipo_jornada: record.tipo_jornada || 'normal',
        notas: record.notas || '',
        pausas: [],
        intervalos: [{ entrada: record.hora_entrada, salida: record.hora_salida || null }],
        historial_modificaciones: [historialEntry],
        ...(record.hora_salida && { finalizada: true }),
        ...(record.horas_normales !== undefined && {
          horas_normales: record.horas_normales,
          horas_extra: record.horas_extra,
          horas_efectivas: record.horas_efectivas,
          horas_trabajadas: record.horas_trabajadas,
          minutos_pausa: record.minutos_pausa || 0,
        }),
      });
      return Response.json({ data });
    }

    // ── Ausencias (admin): listar ausencias de la empresa ──────────
    if (entity === 'ausencias_admin_list') {
      // El gerente ve todas las ausencias; también quien tenga el permiso
      // explícito de ver las vacaciones de todos los compañeros (solo lectura).
      if (!tech.is_admin && permisos.ver_vacaciones_todos !== true) return deny('admin');
      const all = await base44.asServiceRole.entities.Ausencia.list('-fecha_inicio', 500);
      const companyTechs = await base44.asServiceRole.entities.Technician.filter({ company_id: tech.company_id });
      const companyEmails = new Set(companyTechs.map(t => (t.email || '').trim().toLowerCase()));
      const data = all.filter(a => companyEmails.has((a.technician_email || '').trim().toLowerCase()));
      return Response.json({ data });
    }

    // ── Ausencias (admin): actualizar estado de una ausencia ──────
    if (entity === 'ausencia_update') {
      if (!tech.is_admin) return deny('admin');
      const { record_id, updates } = body;
      if (!record_id || !updates) return Response.json({ error: 'record_id y updates requeridos' }, { status: 400 });
      const list = await base44.asServiceRole.entities.Ausencia.filter({ id: record_id });
      const rec = list[0];
      if (!rec) return Response.json({ error: 'No encontrada' }, { status: 404 });
      const companyTechs = await base44.asServiceRole.entities.Technician.filter({ company_id: tech.company_id });
      const companyEmails = new Set(companyTechs.map(t => (t.email || '').trim().toLowerCase()));
      if (!companyEmails.has((rec.technician_email || '').trim().toLowerCase())) {
        return Response.json({ error: 'La ausencia no pertenece a tu empresa' }, { status: 403 });
      }
      const data = await base44.asServiceRole.entities.Ausencia.update(record_id, updates);
      return Response.json({ data });
    }

    // ── Ausencias (admin): eliminar una ausencia ───────────────────
    if (entity === 'ausencia_delete') {
      if (!tech.is_admin) return deny('admin');
      const { record_id } = body;
      if (!record_id) return Response.json({ error: 'record_id requerido' }, { status: 400 });
      const list = await base44.asServiceRole.entities.Ausencia.filter({ id: record_id });
      const rec = list[0];
      if (!rec) return Response.json({ error: 'No encontrada' }, { status: 404 });
      const companyTechs = await base44.asServiceRole.entities.Technician.filter({ company_id: tech.company_id });
      const companyEmails = new Set(companyTechs.map(t => (t.email || '').trim().toLowerCase()));
      if (!companyEmails.has((rec.technician_email || '').trim().toLowerCase())) {
        return Response.json({ error: 'La ausencia no pertenece a tu empresa' }, { status: 403 });
      }
      await base44.asServiceRole.entities.Ausencia.delete(record_id);
      return Response.json({ success: true });
    }

    // ── Admin: actualizar vacaciones de un trabajador ─────────────
    if (entity === 'technician_update_vacaciones') {
      if (!tech.is_admin) return deny('admin');
      const { target_id, updates } = body;
      if (!target_id || !updates) return Response.json({ error: 'target_id y updates requeridos' }, { status: 400 });
      const list = await base44.asServiceRole.entities.Technician.filter({ id: target_id });
      const target = list[0];
      if (!target || target.company_id !== tech.company_id) {
        return Response.json({ error: 'El trabajador no pertenece a tu empresa' }, { status: 403 });
      }
      const safe: any = {};
      if (updates.vacaciones_anuales !== undefined) safe.vacaciones_anuales = Number(updates.vacaciones_anuales);
      if (updates.vacaciones_dias_usados_anteriores !== undefined) safe.vacaciones_dias_usados_anteriores = Number(updates.vacaciones_dias_usados_anteriores);
      if (updates.vacaciones_notas !== undefined) safe.vacaciones_notas = updates.vacaciones_notas;
      const data = await base44.asServiceRole.entities.Technician.update(target_id, safe);
      return Response.json({ data });
    }

    // ── Fichaje (admin): actualizar registro de un trabajador ─────
    if (entity === 'registro_horario_admin_update') {
      if (!tech.is_admin) return deny('admin');
      const { record_id, updates, motivo } = body;
      if (!record_id || !updates) return Response.json({ error: 'record_id y updates requeridos' }, { status: 400 });
      const recList = await base44.asServiceRole.entities.RegistroHorario.filter({ id: record_id });
      const rec = recList[0];
      if (!rec || rec.company_id !== tech.company_id) {
        return Response.json({ error: 'El registro no pertenece a tu empresa' }, { status: 403 });
      }
      const historialEntry = {
        fecha_mod: new Date().toISOString(),
        usuario: creatorName,
        campo: 'edicion_admin',
        valor_anterior: '',
        valor_nuevo: '',
        motivo: motivo || 'Edición por administrador',
      };
      const finalUpdates = {
        ...updates,
        historial_modificaciones: [...(rec.historial_modificaciones || []), historialEntry],
      };
      const data = await base44.asServiceRole.entities.RegistroHorario.update(record_id, finalUpdates);
      return Response.json({ data });
    }

    // ── Actualizar equipo ────────────────────────────────────────
    if (entity === 'equipment_update') {
      const { equipment_id, updates } = body;
      if (!equipment_id || !updates) return Response.json({ error: 'equipment_id y updates requeridos' }, { status: 400 });
      const eqList = await base44.asServiceRole.entities.Equipment.filter({ id: equipment_id });
      const eq = eqList[0];
      if (!eq || !(await assertCompanyClient(eq.client_id))) {
        return Response.json({ error: 'El equipo no pertenece a tu empresa' }, { status: 403 });
      }
      // Notas y documentos adjuntos son de auto-servicio: cualquier técnico activo
      // de la empresa puede actualizarlos. El resto de campos requiere editar_equipos.
      const isSelfService = Object.keys(updates).every((k) => k === 'notes' || k === 'documents');
      if (!isSelfService && !permisos.editar_equipos && !tech.is_admin) return deny('editar_equipos');
      // Recalcular campos F-Gas (tCO₂eq y próxima revisión de fugas) tras el cambio
      const merged = { ...eq, ...updates };
      const fgasUpdates = fgasFieldsFrom(merged);
      const data = await base44.asServiceRole.entities.Equipment.update(equipment_id, { ...updates, ...fgasUpdates });
      return Response.json({ data });
    }

    // ── Crear equipo ─────────────────────────────────────────────
    if (entity === 'equipment_create') {
      if (!permisos.editar_equipos && !tech.is_admin) return deny('editar_equipos');
      const { record } = body;
      if (!record) return Response.json({ error: 'record requerido' }, { status: 400 });
      if (!(await assertCompanyClient(record.client_id))) {
        return Response.json({ error: 'El cliente no pertenece a tu empresa' }, { status: 403 });
      }
      const data = await base44.asServiceRole.entities.Equipment.create({
        ...record,
        ...fgasFieldsFrom(record),
        created_by_name: record.created_by_name || creatorName,
      });
      return Response.json({ data });
    }

    // ── Eliminar equipo ─────────────────────────────────────────
    if (entity === 'equipment_delete') {
      if (!permisos.editar_equipos) return deny('editar_equipos');
      const { equipment_id } = body;
      if (!equipment_id) return Response.json({ error: 'equipment_id requerido' }, { status: 400 });
      const eqList = await base44.asServiceRole.entities.Equipment.filter({ id: equipment_id });
      const eq = eqList[0];
      if (!eq || !(await assertCompanyClient(eq.client_id))) {
        return Response.json({ error: 'El equipo no pertenece a tu empresa' }, { status: 403 });
      }
      // Si es unidad exterior, eliminar también sus unidades interiores asociadas
      if (eq.unit_type === 'exterior') {
        const children = await base44.asServiceRole.entities.Equipment.filter({ parent_equipment_id: equipment_id });
        for (const ch of children) {
          await base44.asServiceRole.entities.Equipment.delete(ch.id);
        }
      }
      await base44.asServiceRole.entities.Equipment.delete(equipment_id);
      return Response.json({ success: true });
    }

    // ── Bulk create revisiones ───────────────────────────────────
    if (entity === 'revisions_bulk_create') {
      if (!permisos.editar_revisiones) return deny('editar_revisiones');
      const { records } = body;
      if (!records?.length) return Response.json({ error: 'records requerido' }, { status: 400 });
      const clientIds = await getCompanyClientIds();
      for (const r of records) {
        if (!clientIds.has(r.client_id)) return Response.json({ error: 'Una revisión no pertenece a tu empresa' }, { status: 403 });
      }
      const stampedRecords = records.map((r) => ({
        technician_name: creatorName,
        technician_id: creatorId,
        technician_email: creatorEmail,
        ...r,
      }));
      const data = await base44.asServiceRole.entities.ScheduledRevision.bulkCreate(stampedRecords);
      return Response.json({ data });
    }

    // ── Eliminar revisiones pendientes de un equipo ──────────────
    if (entity === 'revisions_delete_pending') {
      if (!permisos.editar_revisiones) return deny('editar_revisiones');
      const { equipment_id } = body;
      if (!equipment_id) return Response.json({ error: 'equipment_id requerido' }, { status: 400 });
      const eqList = await base44.asServiceRole.entities.Equipment.filter({ id: equipment_id });
      const eq = eqList[0];
      if (!eq || !(await assertCompanyClient(eq.client_id))) {
        return Response.json({ error: 'El equipo no pertenece a tu empresa' }, { status: 403 });
      }
      const existing = await base44.asServiceRole.entities.ScheduledRevision.filter({ equipment_id, status: 'pending' });
      for (const rev of existing) {
        await base44.asServiceRole.entities.ScheduledRevision.delete(rev.id);
      }
      return Response.json({ success: true });
    }

    // ── Completar varias revisiones de una visita (tabla rápida) ─
    if (entity === 'revisions_bulk_complete') {
      if (!permisos.editar_revisiones) return deny('editar_revisiones');
      const { updates, next_records, technician_name } = body;
      if (!updates?.length) return Response.json({ error: 'updates requerido' }, { status: 400 });
      const clientIds = await getCompanyClientIds();
      const revs = await base44.asServiceRole.entities.ScheduledRevision.filter({ id: { $in: updates.map(u => u.id) } });
      const byId = new Map(revs.map(r => [r.id, r]));
      for (const u of updates) {
        const rev = byId.get(u.id);
        if (!rev || !clientIds.has(rev.client_id)) {
          return Response.json({ error: 'Una revisión no pertenece a tu empresa' }, { status: 403 });
        }
      }
      for (const r of next_records || []) {
        if (!clientIds.has(r.client_id)) {
          return Response.json({ error: 'Una revisión no pertenece a tu empresa' }, { status: 403 });
        }
      }
      const stamped = updates.map(u => ({
        id: u.id,
        status: 'completed',
        completed_date: u.completed_date,
        revision_data: u.revision_data || {},
        notes: u.notes || '',
        next_revision_notes: u.next_revision_notes || '',
        technician_name: technician_name || creatorName,
        technician_id: creatorId,
        technician_email: creatorEmail,
      }));
      await base44.asServiceRole.entities.ScheduledRevision.bulkUpdate(stamped);
      if (next_records?.length) {
        await base44.asServiceRole.entities.ScheduledRevision.bulkCreate(
          next_records.map(r => ({ technician_name: creatorName, technician_id: creatorId, technician_email: creatorEmail, ...r }))
        );
      }
      return Response.json({ updated: stamped.length, created: next_records?.length || 0 });
    }

    // ── Detalle de revisión ──────────────────────────────────────
    if (entity === 'revision_detail') {
      if (!permisos.ver_revisiones) return deny('ver_revisiones');
      const { revision_id } = body;
      if (!revision_id) return Response.json({ error: 'revision_id requerido' }, { status: 400 });
      const revList = await base44.asServiceRole.entities.ScheduledRevision.filter({ id: revision_id });
      const rev = revList[0] || null;
      if (!rev) return Response.json({ data: null });
      if (!(await assertCompanyClient(rev.client_id))) {
        return Response.json({ error: 'La revisión no pertenece a tu empresa' }, { status: 403 });
      }
      const [eqList, cliList, bldList] = await Promise.all([
        rev.equipment_id ? base44.asServiceRole.entities.Equipment.filter({ id: rev.equipment_id }) : Promise.resolve([]),
        rev.client_id ? base44.asServiceRole.entities.Client.filter({ id: rev.client_id }) : Promise.resolve([]),
        rev.building_id ? base44.asServiceRole.entities.Building.filter({ id: rev.building_id }) : Promise.resolve([]),
      ]);
      return Response.json({ data: { revision: rev, equipment: eqList[0] || null, client: cliList[0] || null, building: bldList[0] || null } });
    }

    // ── Plan de mantenimiento: revisiones por equipo ────────────
    if (entity === 'equipment_revisions') {
      if (!permisos.ver_revisiones) return deny('ver_revisiones');
      const { equipment_id } = body;
      if (!equipment_id) return Response.json({ error: 'equipment_id requerido' }, { status: 400 });
      const eqList = await base44.asServiceRole.entities.Equipment.filter({ id: equipment_id });
      const eq = eqList[0];
      if (!eq || !(await assertCompanyClient(eq.client_id))) {
        return Response.json({ error: 'El equipo no pertenece a tu empresa' }, { status: 403 });
      }
      const data = await base44.asServiceRole.entities.ScheduledRevision.filter({ equipment_id });
      return Response.json({ data });
    }

    // ── Plan de mantenimiento: crear revisión ────────────────────
    if (entity === 'revision_create') {
      if (!permisos.editar_revisiones) return deny('editar_revisiones');
      const { record } = body;
      if (!record) return Response.json({ error: 'record requerido' }, { status: 400 });
      if (!(await assertCompanyClient(record.client_id))) {
        return Response.json({ error: 'El cliente no pertenece a tu empresa' }, { status: 403 });
      }
      const data = await base44.asServiceRole.entities.ScheduledRevision.create({
        technician_name: creatorName,
        technician_id: creatorId,
        technician_email: creatorEmail,
        ...record,
      });
      return Response.json({ data });
    }

    // ── Plan de mantenimiento: actualizar revisión ───────────────
    if (entity === 'revision_update') {
      if (!permisos.editar_revisiones) return deny('editar_revisiones');
      const { revision_id, updates } = body;
      if (!revision_id || !updates) return Response.json({ error: 'revision_id y updates requeridos' }, { status: 400 });
      const revList = await base44.asServiceRole.entities.ScheduledRevision.filter({ id: revision_id });
      const rev = revList[0];
      if (!rev || !(await assertCompanyClient(rev.client_id))) {
        return Response.json({ error: 'La revisión no pertenece a tu empresa' }, { status: 403 });
      }
      const data = await base44.asServiceRole.entities.ScheduledRevision.update(revision_id, updates);
      return Response.json({ data });
    }

    // ── Plan de mantenimiento: eliminar revisión ─────────────────
    if (entity === 'revision_delete') {
      if (!permisos.editar_revisiones) return deny('editar_revisiones');
      const { revision_id } = body;
      if (!revision_id) return Response.json({ error: 'revision_id requerido' }, { status: 400 });
      const revList = await base44.asServiceRole.entities.ScheduledRevision.filter({ id: revision_id });
      const rev = revList[0];
      if (!rev || !(await assertCompanyClient(rev.client_id))) {
        return Response.json({ error: 'La revisión no pertenece a tu empresa' }, { status: 403 });
      }
      await base44.asServiceRole.entities.ScheduledRevision.delete(revision_id);
      return Response.json({ success: true });
    }

    // ── Detalle de edificio (para técnicos de sesión propia) ────
    if (entity === 'building_detail') {
      if (!permisos.ver_edificios) return deny('ver_edificios');
      const { building_id } = body;
      if (!building_id) return Response.json({ error: 'building_id requerido' }, { status: 400 });
      const [buildings, equipmentList, revisionsList, incidentsList, obrasList] = await Promise.all([
        base44.asServiceRole.entities.Building.filter({ id: building_id }),
        permisos.ver_equipos ? base44.asServiceRole.entities.Equipment.filter({ building_id }) : Promise.resolve([]),
        permisos.ver_revisiones ? base44.asServiceRole.entities.ScheduledRevision.filter({ building_id }) : Promise.resolve([]),
        permisos.ver_incidencias ? base44.asServiceRole.entities.Incident.filter({ building_id }) : Promise.resolve([]),
        base44.asServiceRole.entities.Obra.filter({ building_id, company_id: tech.company_id }),
      ]);
      const bld = buildings[0] || null;
      if (!bld || !(await assertCompanyClient(bld.client_id))) {
        return Response.json({ error: 'El edificio no pertenece a tu empresa' }, { status: 403 });
      }
      const clientList = bld?.client_id ? await base44.asServiceRole.entities.Client.filter({ id: bld.client_id }) : [];
      return Response.json({ data: { building: bld, client: clientList[0] || null, equipment: equipmentList, revisions: revisionsList, incidents: incidentsList, obras: obrasList } });
    }

    // ── Detalle de equipo (para técnicos de sesión propia) ──────
    if (entity === 'equipment_detail') {
      if (!permisos.ver_equipos) return deny('ver_equipos');
      const { equipment_id } = body;
      if (!equipment_id) return Response.json({ error: 'equipment_id requerido' }, { status: 400 });
      const eqList = await base44.asServiceRole.entities.Equipment.filter({ id: equipment_id });
      const eq = eqList[0] || null;
      if (!eq || !(await assertCompanyClient(eq.client_id))) {
        return Response.json({ error: 'El equipo no pertenece a tu empresa' }, { status: 403 });
      }
      const [clientList, buildingList, revisionsList] = await Promise.all([
        base44.asServiceRole.entities.Client.filter({ id: eq.client_id }),
        base44.asServiceRole.entities.Building.filter({ id: eq.building_id }),
        permisos.ver_revisiones ? base44.asServiceRole.entities.ScheduledRevision.filter({ equipment_id }) : Promise.resolve([]),
      ]);
      return Response.json({ data: { equipment: eq, client: clientList[0] || null, building: buildingList[0] || null, revisions: revisionsList } });
    }

    // ── Detalle de incidencia (para técnicos de sesión propia) ──
    if (entity === 'incident_detail') {
      if (!permisos.ver_incidencias) return deny('ver_incidencias');
      const { incident_id } = body;
      if (!incident_id) return Response.json({ error: 'incident_id requerido' }, { status: 400 });
      const incList = await base44.asServiceRole.entities.Incident.filter({ id: incident_id });
      const inc = incList[0] || null;
      if (!inc || !(await assertCompanyClient(inc.client_id))) {
        return Response.json({ error: 'La incidencia no pertenece a tu empresa' }, { status: 403 });
      }
      const [clientList, buildingList, equipmentList] = await Promise.all([
        inc.client_id ? base44.asServiceRole.entities.Client.filter({ id: inc.client_id }) : Promise.resolve([]),
        inc.building_id ? base44.asServiceRole.entities.Building.filter({ id: inc.building_id }) : Promise.resolve([]),
        inc.equipment_id ? base44.asServiceRole.entities.Equipment.filter({ id: inc.equipment_id }) : Promise.resolve([]),
      ]);
      return Response.json({ data: { incident: inc, client: clientList[0] || null, building: buildingList[0] || null, equipment: equipmentList[0] || null } });
    }

    // ── Actualizar incidencia (para técnicos de sesión propia) ──
    if (entity === 'incident_update') {
      if (!permisos.editar_incidencias) return deny('editar_incidencias');
      const { incident_id, updates } = body;
      if (!incident_id || !updates) return Response.json({ error: 'incident_id y updates requeridos' }, { status: 400 });
      const incList = await base44.asServiceRole.entities.Incident.filter({ id: incident_id });
      const inc = incList[0];
      if (!inc || !(await assertCompanyClient(inc.client_id))) {
        return Response.json({ error: 'La incidencia no pertenece a tu empresa' }, { status: 403 });
      }
      const data = await base44.asServiceRole.entities.Incident.update(incident_id, updates);
      return Response.json({ data });
    }

    // ── Crear incidencia (para técnicos de sesión propia) ─────────
    if (entity === 'incident_create') {
      if (!permisos.editar_incidencias) return deny('editar_incidencias');
      const { record, equipment_status } = body;
      if (!record) return Response.json({ error: 'record requerido' }, { status: 400 });
      if (!record.client_id) return Response.json({ error: 'client_id requerido' }, { status: 400 });
      if (!(await assertCompanyClient(record.client_id))) {
        return Response.json({ error: 'El cliente no pertenece a tu empresa' }, { status: 403 });
      }
      const data = await base44.asServiceRole.entities.Incident.create({
        ...record,
        reported_by: record.reported_by || creatorEmail,
        reported_by_name: record.reported_by_name || creatorName,
        status: record.status || 'pending',
      });
      // Actualizar estado del equipo si se solicitó
      if (equipment_status && record.equipment_id) {
        await base44.asServiceRole.entities.Equipment.update(record.equipment_id, { status: equipment_status });
      }
      // Notificar a gerentes de la empresa
      const admins = await base44.asServiceRole.entities.Technician.filter({ company_id: tech.company_id, is_admin: true });
      for (const a of admins) {
        const e = (a.email || a.user_email || '').trim().toLowerCase();
        if (!e) continue;
        await base44.asServiceRole.entities.Notificacion.create({
          recipient_email: e,
          recipient_type: 'gerente',
          company_id: tech.company_id,
          tipo: 'incidencia_nueva',
          titulo: `Nueva incidencia: ${record.title || ''}`,
          mensaje: `${creatorName} ha reportado la incidencia "${record.title || ''}".`,
          link: `/IncidentDetail?id=${data.id}`,
          leida: false,
          archived: false,
          datos: { incident_id: data.id, client_id: record.client_id },
        });
      }
      return Response.json({ data });
    }

    // ── Eliminar incidencia (para técnicos de sesión propia) ─────
    if (entity === 'incident_delete') {
      if (!permisos.editar_incidencias) return deny('editar_incidencias');
      const { incident_id } = body;
      if (!incident_id) return Response.json({ error: 'incident_id requerido' }, { status: 400 });
      const incList = await base44.asServiceRole.entities.Incident.filter({ id: incident_id });
      const inc = incList[0];
      if (!inc || !(await assertCompanyClient(inc.client_id))) {
        return Response.json({ error: 'La incidencia no pertenece a tu empresa' }, { status: 403 });
      }
      await base44.asServiceRole.entities.Incident.delete(incident_id);
      return Response.json({ success: true });
    }

    // ── Asignar / reasignar técnicos a una incidencia ─────────────
    // Gerente (is_admin) o administración (worker_type='administracion') pueden asignar.
    // Recibe: incident_id, assigned (array de {technician_id, technician_name, technician_email})
    // Acumula all_assignees (nunca se vacía), actualiza assigned_technicians y registra history.
    if (entity === 'incident_assign') {
      const canAssign = tech.is_admin || tech.worker_type === 'administracion';
      if (!canAssign) return Response.json({ error: 'Sin permiso para asignar incidencias' }, { status: 403 });
      const { incident_id, assigned } = body;
      if (!incident_id) return Response.json({ error: 'incident_id requerido' }, { status: 400 });
      if (!Array.isArray(assigned)) return Response.json({ error: 'assigned debe ser un array' }, { status: 400 });
      const incList = await base44.asServiceRole.entities.Incident.filter({ id: incident_id });
      const inc = incList[0];
      if (!inc || !(await assertCompanyClient(inc.client_id))) {
        return Response.json({ error: 'La incidencia no pertenece a tu empresa' }, { status: 403 });
      }

      const prevAssigned: any[] = Array.isArray(inc.assigned_technicians) ? inc.assigned_technicians : [];
      const prevIds = new Set(prevAssigned.map((a: any) => a.technician_id));
      // Validar que todos los técnicos asignados pertenecen a la empresa
      const companyTechs = await base44.asServiceRole.entities.Technician.filter({ company_id: tech.company_id });
      const companyTechIds = new Set(companyTechs.map(t => t.id));
      const assignedClean = assigned.filter(a => companyTechIds.has(a.technician_id));
      const newIds = new Set(assignedClean.map(a => a.technician_id));
      const newlyAdded = assignedClean.filter(a => !prevIds.has(a.technician_id));

      // Acumular all_assignees (nunca se vacía)
      const allAssignees = Array.from(new Set([
        ...(Array.isArray(inc.all_assignees) ? inc.all_assignees : []),
        ...assignedClean.map(a => a.technician_id),
      ]));

      const historyEntry = {
        date: new Date().toISOString(),
        technician: creatorName,
        label: prevAssigned.length === 0 ? 'asignacion' : 'reasignacion',
        comment: `Asignación actualizada a: ${assignedClean.map(a => a.technician_name).join(', ') || 'sin asignar'}`,
      };

      const updates: any = {
        assigned_technicians: assignedClean,
        assigned_technician_id: assignedClean[0]?.technician_id || null,
        all_assignees: allAssignees,
        history: [...(Array.isArray(inc.history) ? inc.history : []), historyEntry],
      };
      const data = await base44.asServiceRole.entities.Incident.update(incident_id, updates);

      // Notificar a los técnicos recién asignados
      for (const a of newlyAdded) {
        const e = (a.technician_email || '').trim().toLowerCase();
        if (!e) continue;
        await base44.asServiceRole.entities.Notificacion.create({
          recipient_email: e,
          recipient_type: 'trabajador',
          company_id: tech.company_id,
          tipo: 'incidencia_asignacion',
          titulo: `Incidencia asignada: ${inc.title || ''}`,
          mensaje: `${creatorName} te ha asignado la incidencia "${inc.title || ''}".`,
          link: `/IncidentDetail?id=${incident_id}`,
          leida: false,
          archived: false,
          datos: { incident_id, assigned_by: creatorEmail },
        });
      }

      return Response.json({ data });
    }

    // ── Incidencias por equipo ───────────────────────────────────
    if (entity === 'incidents_by_equipment') {
      if (!permisos.ver_incidencias) return deny('ver_incidencias');
      const { equipment_id } = body;
      if (!equipment_id) return Response.json({ error: 'equipment_id requerido' }, { status: 400 });
      const eqList = await base44.asServiceRole.entities.Equipment.filter({ id: equipment_id });
      const eq = eqList[0];
      if (!eq || !(await assertCompanyClient(eq.client_id))) {
        return Response.json({ error: 'El equipo no pertenece a tu empresa' }, { status: 403 });
      }
      const data = await base44.asServiceRole.entities.Incident.filter({ equipment_id }, '-created_date');
      return Response.json({ data });
    }

    // ── Registros L+D: leer por equipo ──────────────────────────
    if (entity === 'ld_registros') {
      if (!permisos.ver_equipos) return deny('ver_equipos');
      const { equipment_id } = body;
      if (!equipment_id) return Response.json({ error: 'equipment_id requerido' }, { status: 400 });
      const eqList = await base44.asServiceRole.entities.Equipment.filter({ id: equipment_id });
      const eq = eqList[0];
      if (!eq || !(await assertCompanyClient(eq.client_id))) {
        return Response.json({ error: 'El equipo no pertenece a tu empresa' }, { status: 403 });
      }
      const data = await base44.asServiceRole.entities.RegistroLD.filter({ equipment_id });
      return Response.json({ data });
    }

    // ── Registros L+D: crear ─────────────────────────────────────
    if (entity === 'ld_create') {
      if (!permisos.editar_revisiones) return deny('editar_revisiones');
      const { record } = body;
      if (!record) return Response.json({ error: 'record requerido' }, { status: 400 });
      if (!(await assertCompanyClient(record.client_id))) {
        return Response.json({ error: 'El cliente no pertenece a tu empresa' }, { status: 403 });
      }
      const data = await base44.asServiceRole.entities.RegistroLD.create({
        tecnico_nombre: creatorName,
        ...record,
      });
      return Response.json({ data });
    }

    // ── Registros L+D: actualizar ────────────────────────────────
    if (entity === 'ld_update') {
      if (!permisos.editar_revisiones) return deny('editar_revisiones');
      const { record_id, updates } = body;
      if (!record_id || !updates) return Response.json({ error: 'record_id y updates requeridos' }, { status: 400 });
      const recList = await base44.asServiceRole.entities.RegistroLD.filter({ id: record_id });
      const rec = recList[0];
      if (!rec || !(await assertCompanyClient(rec.client_id))) {
        return Response.json({ error: 'El registro no pertenece a tu empresa' }, { status: 403 });
      }
      const data = await base44.asServiceRole.entities.RegistroLD.update(record_id, updates);
      return Response.json({ data });
    }

    // ── Registros L+D: eliminar ──────────────────────────────────
    if (entity === 'ld_delete') {
      if (!permisos.editar_revisiones) return deny('editar_revisiones');
      const { record_id } = body;
      if (!record_id) return Response.json({ error: 'record_id requerido' }, { status: 400 });
      const recList = await base44.asServiceRole.entities.RegistroLD.filter({ id: record_id });
      const rec = recList[0];
      if (!rec || !(await assertCompanyClient(rec.client_id))) {
        return Response.json({ error: 'El registro no pertenece a tu empresa' }, { status: 403 });
      }
      await base44.asServiceRole.entities.RegistroLD.delete(record_id);
      return Response.json({ success: true });
    }

    // ── Citas solicitadas por los clientes (gestión del técnico) ──
    if (entity === 'citas_list') {
      const all = await base44.asServiceRole.entities.Cita.list('-created_date');
      const clientIds = await getCompanyClientIds();
      let data = all.filter((c: any) => clientIds.has(c.client_id) || c.company_id === tech.company_id);
      // Por defecto, el técnico ve las citas de los clientes que tiene asignados.
      const soloMias = body.solo_mias !== false;
      if (soloMias && !tech.is_admin) {
        const miEmail = (tech.email || '').trim().toLowerCase();
        data = data.filter((c: any) =>
          (c.tecnico_email || '').toLowerCase() === miEmail ||
          (Array.isArray(c.tecnicos_asignados) && c.tecnicos_asignados.some((a: any) => (a.technician_email || '').toLowerCase() === miEmail))
        );
      }
      return Response.json({ data });
    }
    if (entity === 'cita_update') {
      const { record_id, updates } = body;
      if (!record_id || !updates) return Response.json({ error: 'record_id y updates requeridos' }, { status: 400 });
      const list = await base44.asServiceRole.entities.Cita.filter({ id: record_id });
      const cita = list[0];
      if (!cita) return Response.json({ error: 'No encontrada' }, { status: 404 });
      if (!(await assertCompanyClient(cita.client_id))) {
        return Response.json({ error: 'La cita no pertenece a tu empresa' }, { status: 403 });
      }
      // Solo se permite cambiar estado y notas internas.
      const safe: any = {};
      if (updates.estado) safe.estado = updates.estado;
      if (updates.notas_tecnico !== undefined) safe.notas_tecnico = updates.notas_tecnico;
      const data = await base44.asServiceRole.entities.Cita.update(record_id, safe);
      return Response.json({ data });
    }

    // ── Técnicos de la empresa (solo admin de empresa) ────────────
    if (entity === 'technicians') {
      if (!tech.is_admin) return deny('admin');
      const data = await base44.asServiceRole.entities.Technician.filter({ company_id: tech.company_id });
      return Response.json({ data });
    }

    // ── Crear técnico en la empresa (solo admin de empresa) ───────
    if (entity === 'technician_create') {
      if (!tech.is_admin) return deny('admin');
      const { record } = body;
      if (!record) return Response.json({ error: 'record requerido' }, { status: 400 });
      // Evitar emails duplicados: un mismo email no puede estar en dos fichas
      // (rompería la resolución de login y de proxy, mezclando trabajadores)
      const emailNorm = (record.email || '').trim().toLowerCase();
      if (!emailNorm) return Response.json({ error: 'Email obligatorio' }, { status: 400 });
      const allTechs = await base44.asServiceRole.entities.Technician.list();
      const dup = allTechs.find(t => (t.email || '').trim().toLowerCase() === emailNorm);
      if (dup) {
        return Response.json({ error: 'Ya existe un trabajador con este email. Cada trabajador debe tener un email único.' }, { status: 400 });
      }
      const createRec = { ...record };
      if (createRec.portal_password && !isHashed(createRec.portal_password)) {
        createRec.portal_password = await hashPassword(createRec.portal_password);
      }
      const data = await base44.asServiceRole.entities.Technician.create({
        ...createRec,
        email: record.email,
        company_id: tech.company_id,
        company_name: tech.company_name,
        status: record.status || 'active',
      });
      return Response.json({ data });
    }

    // ── Actualizar técnico de la empresa (solo admin de empresa) ─
    if (entity === 'technician_update') {
      if (!tech.is_admin) return deny('admin');
      const { technician_id, updates } = body;
      if (!technician_id || !updates) return Response.json({ error: 'technician_id y updates requeridos' }, { status: 400 });
      const target = (await base44.asServiceRole.entities.Technician.filter({ id: technician_id }))[0];
      if (!target || target.company_id !== tech.company_id) {
        return Response.json({ error: 'El técnico no pertenece a tu empresa' }, { status: 403 });
      }
      // No permitir cambiar company_id desde el proxy de empresa
      const safe = { ...updates };
      delete safe.company_id;
      if (safe.portal_password && !isHashed(safe.portal_password)) {
        safe.portal_password = await hashPassword(safe.portal_password);
      }
      // Evitar emails duplicados al actualizar (igual que en el alta)
      if (safe.email && safe.email.trim().toLowerCase() !== (target.email || '').trim().toLowerCase()) {
        const emailNorm = safe.email.trim().toLowerCase();
        const allTechs = await base44.asServiceRole.entities.Technician.list();
        const dup = allTechs.find(t => t.id !== technician_id && (t.email || '').trim().toLowerCase() === emailNorm);
        if (dup) {
          return Response.json({ error: 'Ya existe un trabajador con este email. Cada trabajador debe tener un email único.' }, { status: 400 });
        }
      }
      const data = await base44.asServiceRole.entities.Technician.update(technician_id, safe);
      return Response.json({ data });
    }

    // ── Eliminar técnico de la empresa (solo admin de empresa) ───
    if (entity === 'technician_delete') {
      if (!tech.is_admin) return deny('admin');
      const { technician_id } = body;
      if (!technician_id) return Response.json({ error: 'technician_id requerido' }, { status: 400 });
      const target = (await base44.asServiceRole.entities.Technician.filter({ id: technician_id }))[0];
      if (!target || target.company_id !== tech.company_id) {
        return Response.json({ error: 'El técnico no pertenece a tu empresa' }, { status: 403 });
      }
      const companyId = target.company_id;
      const wasAdmin = !!target.is_admin;
      await base44.asServiceRole.entities.Technician.delete(technician_id);

      // Salvavidas: si se elimina al gerente y no queda ningún admin en la empresa,
      // promocionar automáticamente al trabajador activo más antiguo.
      let promovido = null;
      if (wasAdmin && companyId) {
        const restantes = (await base44.asServiceRole.entities.Technician.filter({ company_id: companyId }))
          .filter(t => t.status !== 'inactive');
        if (restantes.length > 0 && !restantes.some(t => t.is_admin)) {
          const candidato = [...restantes]
            .sort((a, b) => (a.created_date || '').localeCompare(b.created_date || ''))[0];
          if (candidato) {
            await base44.asServiceRole.entities.Technician.update(candidato.id, { is_admin: true });
            promovido = { id: candidato.id, name: candidato.name, email: candidato.email };
          }
        }
      }
      return Response.json({ success: true, promovido });
    }

    // ── Invitar cliente al portal (crea usuario en AppSettings.client_users) ──
    if (entity === 'client_invite') {
      if (!tech.is_admin) return deny('admin');
      const { client_id, email, password, can_edit } = body;
      if (!client_id || !email || !password) return Response.json({ error: 'client_id, email y password requeridos' }, { status: 400 });
      if (!(await assertCompanyClient(client_id))) {
        return Response.json({ error: 'El cliente no pertenece a tu empresa' }, { status: 403 });
      }
      const settings = await base44.asServiceRole.entities.AppSettings.filter({ setting_key: 'main' });
      const s = settings[0];
      if (!s) return Response.json({ error: 'Configuración no encontrada' }, { status: 500 });
      const users = Array.isArray(s.client_users) ? [...s.client_users] : [];
      const idx = users.findIndex(u => u.client_id === client_id && (u.email || '').toLowerCase() === email.trim().toLowerCase());
      const entry = { email: email.trim().toLowerCase(), password, client_id, can_edit: !!can_edit };
      if (idx >= 0) users[idx] = entry; else users.push(entry);
      const updated = await base44.asServiceRole.entities.AppSettings.update(s.id, { client_users: users });
      // Vincular el email al cliente
      await base44.asServiceRole.entities.Client.update(client_id, { user_email: email.trim().toLowerCase() });
      return Response.json({ data: entry });
    }

    // ── Eliminar acceso de cliente al portal ──────────────────────
    if (entity === 'client_user_delete') {
      if (!tech.is_admin) return deny('admin');
      const { client_id, email } = body;
      if (!client_id || !email) return Response.json({ error: 'client_id y email requeridos' }, { status: 400 });
      if (!(await assertCompanyClient(client_id))) {
        return Response.json({ error: 'El cliente no pertenece a tu empresa' }, { status: 403 });
      }
      const settings = await base44.asServiceRole.entities.AppSettings.filter({ setting_key: 'main' });
      const s = settings[0];
      if (!s) return Response.json({ error: 'Configuración no encontrada' }, { status: 500 });
      const users = (Array.isArray(s.client_users) ? s.client_users : []).filter(
        u => !(u.client_id === client_id && (u.email || '').toLowerCase() === email.trim().toLowerCase())
      );
      await base44.asServiceRole.entities.AppSettings.update(s.id, { client_users: users });
      return Response.json({ success: true });
    }

    // ── Documentos de trabajadores (nóminas, contratos, etc.) ─────
    if (entity === 'worker_documents') {
      const { target_email } = body;
      const emailToUse = target_email || technician_email;
      const targetTechs = await base44.asServiceRole.entities.Technician.filter({ email: emailToUse });
      const target = targetTechs[0];
      if (!target || target.company_id !== tech.company_id) {
        return Response.json({ data: [] });
      }
      const data = await base44.asServiceRole.entities.WorkerDocument.filter({ technician_email: emailToUse });
      return Response.json({ data });
    }

    // ── Subir documento a un trabajador (solo gerente) ──────────────
    if (entity === 'worker_document_create') {
      if (!tech.is_admin) return deny('admin');
      const { record } = body;
      if (!record || !record.technician_email || !record.file_url) {
        return Response.json({ error: 'record, technician_email y file_url requeridos' }, { status: 400 });
      }
      const targetTechs = await base44.asServiceRole.entities.Technician.filter({ email: record.technician_email });
      const target = targetTechs[0];
      if (!target || target.company_id !== tech.company_id) {
        return Response.json({ error: 'El trabajador no pertenece a tu empresa' }, { status: 403 });
      }
      const data = await base44.asServiceRole.entities.WorkerDocument.create({
        ...record,
        technician_id: target.id,
        technician_name: target.name,
        company_id: tech.company_id,
        uploaded_by: tech.email,
        fecha: record.fecha || new Date().toISOString().slice(0, 10),
      });
      return Response.json({ data });
    }

    // ── Eliminar documento de un trabajador (solo gerente) ──────────
    if (entity === 'worker_document_delete') {
      if (!tech.is_admin) return deny('admin');
      const { document_id } = body;
      if (!document_id) return Response.json({ error: 'document_id requerido' }, { status: 400 });
      const docs = await base44.asServiceRole.entities.WorkerDocument.filter({ id: document_id });
      const doc = docs[0];
      if (!doc || doc.company_id !== tech.company_id) {
        return Response.json({ error: 'El documento no pertenece a tu empresa' }, { status: 403 });
      }
      await base44.asServiceRole.entities.WorkerDocument.delete(document_id);
      return Response.json({ success: true });
    }

    // ── Proxy STEL Order (para técnicos en sesión propia) ──────────
    // Permite a los trabajadores acceder a clientes, artículos y crear albaranes
    // en STEL Order sin necesidad de sesión Base44, usando la API key configurada
    // por el gerente en AppSettings.
    if (entity === 'stel_proxy') {
      const { action, payload = {} } = body;
      const settingsList = await base44.asServiceRole.entities.AppSettings.filter({ setting_key: 'main' });
      const stelCfg = settingsList?.[0]?.integrations?.stel_order;
      if (!stelCfg?.enabled) return Response.json({ error: 'STEL Order no activado' }, { status: 400 });
      const apiKey = Deno.env.get('STEL_API_KEY') || stelCfg.api_key;
      if (!apiKey) return Response.json({ error: 'STEL API Key no configurada' }, { status: 400 });

      const STEL_BASE = 'https://app.stelorder.com/app';
      const stelGet = async (path, params = {}) => {
        const qs = Object.keys(params).length ? '?' + new URLSearchParams(params).toString() : '';
        const res = await fetch(`${STEL_BASE}${path}${qs}`, { headers: { 'APIKEY': apiKey } });
        const text = await res.text();
        if (!res.ok) throw new Error(`STEL ${res.status}: ${text.substring(0, 200)}`);
        return JSON.parse(text);
      };
      const stelPost = async (path, body) => {
        const res = await fetch(`${STEL_BASE}${path}`, {
          method: 'POST', headers: { 'Content-Type': 'application/json', 'APIKEY': apiKey }, body: JSON.stringify(body),
        });
        const text = await res.text();
        if (!res.ok) throw new Error(`STEL ${res.status}: ${text.substring(0, 200)}`);
        return JSON.parse(text);
      };
      const mapClient = (c) => ({
        id: c.id, name: c['legal-name'] || c.name || '', tradeName: c['trade-name'] || '',
        fiscalId: c['fiscal-id'] || '', email: c.email || '', phone: c.phone || '',
        address: c.address || '', city: c.city || '', postalCode: c['postal-code'] || '',
        province: c.province || '', country: c.country || '', notes: c.notes || '', reference: c.reference || '',
        source: 'stel',
      });

      if (action === 'testConnection') {
        await stelGet('/clients', {});
        return Response.json({ data: { ok: true, message: 'Conexión correcta con STEL Order' } });
      }

      if (action === 'listClients') {
        // STEL limita a 100 por defecto; paginamos con limit=500 + offset
        const all = [];
        const seen = new Set();
        let offset = 0;
        for (let p = 0; p < 20; p++) {
          const data = await stelGet('/clients', { limit: 500, offset });
          const list = Array.isArray(data) ? data : (data.clients || data.data || []);
          let newCount = 0;
          for (const c of list) {
            if (c.id && !seen.has(c.id)) { seen.add(c.id); all.push(c); newCount++; }
          }
          if (list.length < 500 || newCount === 0) break;
          offset += 500;
        }
        return Response.json({ data: all.map(mapClient) });
      }

      if (action === 'searchProducts') {
        const { query = '' } = payload;
        const [prodData, svcData] = await Promise.all([
          stelGet('/products', {}).catch(() => []),
          stelGet('/services', {}).catch(() => []),
        ]);
        let products = Array.isArray(prodData) ? prodData : (prodData.products || prodData.data || []);
        let services = Array.isArray(svcData) ? svcData : (svcData.services || svcData.data || []);
        products = products.map(p => ({ ...p, _type: 'product' }));
        services = services.map(s => ({ ...s, _type: 'service' }));
        let list = [...products, ...services];
        if (query.trim()) {
          const q = query.toLowerCase();
          list = list.filter(p => {
            const name = (p.name || '').toLowerCase();
            const ref = (p.reference || p['full-reference'] || '').toLowerCase();
            return name.includes(q) || ref.includes(q);
          });
        }
        return Response.json({ data: list.slice(0, 50).map(p => {
          const taxPath = p['primary-tax-path'] || '';
          const taxIdMatch = taxPath.match(/\/taxLines\/(\d+)/);
          return {
            id: p.id, type: p._type, name: p.name || '', description: p.description || '',
            price: p['sales-price'] ?? 0,
            taxId: p['primary-tax-id'] || (taxIdMatch ? parseInt(taxIdMatch[1]) : null),
            reference: p['full-reference'] || p.reference || '', source: 'stel',
          };
        }) });
      }

      if (action === 'createAlbaran') {
        const { clientId, fecha, titulo, lineas, notas } = payload;
        const fechaISO = fecha && fecha.includes('T') ? fecha : `${fecha}T00:00:00+0000`;
        const lines = lineas.map(l => ({
          'line-type': 'ITEM',
          'item-id': l.productId,
          description: l.concepto || undefined,
          units: l.cantidad,
          quantity: l.cantidad,
          price: l.precio,
          'unit-price': l.precio,
          ...(l.taxId ? { 'primary-tax-id': l.taxId } : {}),
        }));
        const stelBody = {
          'account-id': clientId, date: fechaISO, notes: notas || '', lines,
        };
        if (titulo && titulo.trim()) {
          stelBody.subject = titulo.trim();
          stelBody.name = titulo.trim();
        }
        const albaran = await stelPost('/workDeliveryNotes', stelBody);
        return Response.json({ data: albaran });
      }

      return Response.json({ error: 'Acción STEL no válida' }, { status: 400 });
    }

    return Response.json({ error: 'entity no válida' }, { status: 400 });
  } catch (error) {
    return Response.json({ error: error.message }, { status: 500 });
  }
});