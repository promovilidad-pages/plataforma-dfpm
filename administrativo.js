/* =============================================
   PLATAFORMA DFPM — Pestaña "Administrativo": Documentos STD y Convenios
   El STD del MTC no se conecta con sistemas externos: todo se registra a mano.
   EN DISEÑO: solo se muestra en la demo local. Falta crear las tablas (documentos_std, documentos_pases,
   convenios, convenios_avances) con sus reglas en Supabase.
   ============================================= */
(function () {
  // Supuestos por confirmar con el equipo
  const DIAS_DEMORA   = 10;  // días calendario en una misma oficina para marcarlo "Demorado"
  const DIAS_REVISION = 7;   // días sin mirar el STD para avisar que toca revisarlo
  const DIAS_AVISO    = 90;  // días antes del vencimiento para marcar un convenio "Por vencer"
  // Convenios con ciudades: los publica el Observatorio Nacional de Movilidad desde el Google Sheet (solo lectura)
  const OBS_URL = 'https://script.google.com/macros/s/AKfycbxGtEY-WPxG5DE4C-7eaRnrIZmG6vi0y7Xd0uxmjTgpNDIGllnisiQ4Er01yEuG4Rzn/exec?tipo=indicadores';
  const OBS_COPIA = 'dfpm-convenios-ciudades';
  const ETAPAS = ['Reunión con la entidad', 'Presentación (PPT)', 'Elaboración del proyecto', 'Coordinación con Legal', 'Revisión de la entidad', 'Firma'];

  const ORIGENES   = ['Externa', 'Interna'];
  const TIPOS_DOC  = ['Solicitud', 'Informe', 'Proyecto de informe', 'Oficio', 'Proyecto de oficio', 'Memorando', 'Carta', 'Otro'];
  const CLASES     = ['Marco', 'Específico 01', 'Específico 02', 'Adenda Marco', 'Adenda Específico'];
  const TIPOS_CONV = ['Universidad', 'Cooperante', 'Entidad pública', 'Empresa', 'Municipalidad', 'Otro'];
  const TABLAS = ['documentos_std', 'documentos_pases', 'convenios', 'convenios_avances'];

  const st = { tab: 'docs', dir: '', docs: [], pases: [], conv: [], avances: [], estado: '', q: '', actual: null, pase: null, obs: null, obsError: '' };
  const $ = id => document.getElementById(id);
  const e = s => String(s ?? '').replace(/[&<>"']/g, c => '&#' + c.charCodeAt(0) + ';');
  const norm = s => String(s ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/\s+/g, ' ').trim();
  const hoy = () => new Date().toLocaleDateString('sv');
  const dias = (a, b) => Math.round((new Date(b + 'T00:00:00') - new Date(a + 'T00:00:00')) / 864e5);
  const fecha = f => f ? f.split('-').reverse().join('/') : '—';
  const nDias = n => n === 1 ? '1 día' : n + ' días';
  const hace = n => n <= 0 ? 'Hoy' : 'Hace ' + nDias(n);
  const ops = (l, v) => l.map(x => `<option${x === v ? ' selected' : ''}>${e(x)}</option>`).join('');
  const link = (u, t) => u ? `<a href="${e(urlSegura(u))}" target="_blank" rel="noopener noreferrer">${t}</a>` : '';
  const porFecha = (a, b) => a.fecha.localeCompare(b.fecha) || a.id - b.id;

  // ───────────── Cálculos ─────────────
  // Cada pase dura hasta el siguiente; el último, hasta hoy o hasta que se atendió
  function verDoc(d) {
    const ps = st.pases.filter(p => p.documento_id === d.id).sort(porFecha);
    const fin = d.fecha_atencion || hoy();
    const pases = ps.map((p, i) => ({ ...p, dias: Math.max(0, dias(p.fecha, ps[i + 1]?.fecha || fin)), ultimo: i === ps.length - 1 }));
    const ult = pases[pases.length - 1];
    const estado = d.fecha_atencion ? 'Atendido' : (ult?.dias || 0) > DIAS_DEMORA ? 'Demorado' : 'En trámite';
    const sinRevisar = d.fecha_atencion ? 0 : dias(d.revisado || d.fecha_ingreso, hoy());
    return { ...d, pases, oficina: ult?.oficina || '—', enOficina: ult?.dias || 0, total: Math.max(0, dias(d.fecha_ingreso, fin)), estado,
      sinRevisar, porRevisar: sinRevisar > DIAS_REVISION, enlaces: d.enlaces || [], finales: d.enlaces_final || [] };
  }
  function verConv(c) {
    const faltan = c.fecha_fin ? dias(hoy(), c.fecha_fin) : null;
    const enProceso = !c.fecha_firma && !c.fecha_fin;
    const estado = enProceso ? 'En proceso' : faltan == null ? 'Vigente' : faltan < 0 ? 'Vencido' : faltan <= DIAS_AVISO ? 'Por vencer' : 'Vigente';
    const comp = c.compromisos || [];
    const pases = st.avances.filter(a => a.convenio_id === c.id).sort(porFecha);
    const ult = pases[pases.length - 1];
    return { ...c, faltan, enProceso, estado, comp, hechos: comp.filter(x => x.hecho).length, pases, etapa: ult?.etapa || '', desde: ult?.fecha, enlaces: c.enlaces || [] };
  }
  const CLASE = { 'Atendido':'bg-comp', 'Vigente':'bg-comp', 'En trámite':'bg-proc', 'En proceso':'bg-proc', 'Por vencer':'bg-pend', 'Demorado':'bg-block', 'Vencido':'bg-block', 'Por confirmar':'bg-pend' };
  const chip = s => `<span class="badge ${CLASE[s] || ''}">${e(s)}</span>`;

  // ───────────── Carga y dibujo ─────────────
  async function mostrar(dir) {
    st.dir = dir;
    const r = await Promise.all(TABLAS.map(t => sb.from(t).select('*')));
    if (st.dir !== dir) return;   // cambió de dirección mientras cargaba
    const err = r.find(x => x.error);
    if (err) { $('adminPanel').innerHTML = `<div class="empty-state">No se pudo cargar: ${e(err.error.message)}</div>`; return; }
    [st.docs, st.pases, st.conv, st.avances] = r.map(x => x.data);
    pintar();
  }

  function pintar() {
    if (st.tab === 'ciudad' && st.dir !== 'DFPM') st.tab = 'conv';
    const docs = st.tab === 'docs', ciudad = st.tab === 'ciudad';
    const oculto = docs && !Dir.veInterno(st.dir);
    const puede = Dir.puedeGrabar(st.dir);
    $('adminPanel').innerHTML = `
      <div class="category-tabs" role="group" aria-label="Sección administrativa">
        <button class="ad-tab" data-acc="tab" data-v="docs" aria-pressed="${docs}"><i class="fa-solid fa-file-signature"></i> Documentos STD</button>
        ${st.dir === 'DFPM' ? `<button class="ad-tab" data-acc="tab" data-v="ciudad" aria-pressed="${ciudad}"><i class="fa-solid fa-city"></i> Convenios con ciudades</button>` : ''}
        <button class="ad-tab" data-acc="tab" data-v="conv" aria-pressed="${st.tab === 'conv'}"><i class="fa-solid fa-handshake"></i> Convenios con entidades</button>
      </div>
      ${oculto ? `<div class="content-feed"><div class="empty-state"><i class="fa-solid fa-lock"></i> Los documentos STD de ${e(st.dir)} solo los ve su equipo.</div></div>`
      : ciudad ? panelCiudades() : `${docs ? kpisDocs() : kpisConv()}
      <div class="content-feed">
        <div class="feed-header">
          <span>${docs ? 'Seguimiento de hojas de ruta' : 'Convenios con entidades'} ${puede ? '' : Dir.chipSoloLectura()}</span>
          <div class="ad-filtros">
            <input type="search" id="adQ" class="select-small" placeholder="${docs ? 'Buscar HR o asunto…' : 'Buscar entidad…'}" aria-label="Buscar" value="${e(st.q)}"/>
            <select id="adEstado" class="select-small" aria-label="Estado"><option value="">Todos los estados</option>${ops(docs ? ['En trámite', 'Demorado', 'Por revisar', 'Atendido'] : ['En proceso', 'Vigente', 'Por vencer', 'Vencido'], st.estado)}</select>
            ${puede ? `<button class="btn-primary btn-sm" data-acc="nuevo">+ ${docs ? 'Hoja de ruta' : 'Convenio'}</button>` : ''}
          </div>
        </div>
        <div class="ad-tabla" id="adTabla"></div>
      </div>
      ${docs ? oficinas() : ''}`}`;
    if (ciudad) { if (st.obs) tablaCiudades(); else if (!st.obsError) cargarCiudades(); }
    else if (!oculto) tabla();
  }

  const kpi = (n, t, sub) => `<div class="kpi-card"><div class="kpi-lbl">${t}</div><div class="kpi-val">${n}</div><div class="ad-sub">${sub}</div></div>`;
  const deDir = l => l.filter(x => x.direccion === st.dir);
  const cuenta = (l, s) => l.filter(x => x.estado === s).length;

  function kpisDocs() {
    const l = deDir(st.docs).map(verDoc), at = l.filter(d => d.estado === 'Atendido');
    return `<div class="ad-kpis">
        ${kpi(l.length - at.length, 'Sin atender', 'En trámite y demorados')}
        ${kpi(cuenta(l, 'Demorado'), 'Demorados', `Más de ${DIAS_DEMORA} días en una oficina`)}
        ${kpi(l.filter(d => d.porRevisar).length, 'Por revisar en el STD', `Más de ${DIAS_REVISION} días sin revisar`)}
        ${kpi(at.length, 'Atendidos', at.length ? `En ${nDias(Math.round(at.reduce((s, d) => s + d.total, 0) / at.length))} en promedio` : 'Todavía ninguno')}
      </div>`;
  }
  function oficinas() {
    const of = {};
    deDir(st.docs).map(verDoc).forEach(d => d.pases.forEach(p => { (of[p.oficina] ||= []).push(p.dias); }));
    const top = Object.entries(of).map(([o, v]) => [o, Math.round(v.reduce((a, b) => a + b, 0) / v.length)]).sort((a, b) => b[1] - a[1]).slice(0, 5);
    const max = Math.max(1, ...top.map(t => t[1]));
    return top.length ? `<div class="content-feed ad-oficinas"><h3>Días promedio por oficina</h3>${top.map(([o, n]) =>
      `<div class="ad-of"><span>${e(o)}</span><div class="ad-pista"><div style="width:${n / max * 100}%"></div></div><b>${nDias(n)}</b></div>`).join('')}</div>` : '';
  }
  function kpisConv() {
    const l = deDir(st.conv).map(verConv), vig = l.filter(c => ['Vigente', 'Por vencer'].includes(c.estado)), ent = x => new Set(x.map(c => norm(c.entidad))).size;
    return `<div class="ad-kpis">
      ${kpi(`${ent(vig)}/${ent(l)}`, 'Entidades con convenio vigente', 'Universidades, cooperantes y otras')}
      ${kpi(vig.length, 'Convenios vigentes', 'Marco, específicos y adendas')}
      ${kpi(cuenta(l, 'Por vencer'), 'Por vencer', `En los próximos ${DIAS_AVISO} días`)}
      ${kpi(cuenta(l, 'En proceso'), 'En proceso', 'Todavía sin firma')}
    </div>`;
  }

  const clip = x => { const n = x.enlaces.length + (x.finales?.length || 0); return n ? ` · <span class="ad-nw"><i class="fa-solid fa-paperclip"></i> ${n}</span>` : ''; };
  function etapaHtml(c) {
    const n = ETAPAS.indexOf(c.etapa) + 1;
    return n ? `${e(c.etapa)}<div class="ad-pasos" role="img" aria-label="Etapa ${n} de ${ETAPAS.length}">${ETAPAS.map((_, i) => `<i class="${i < n ? 'si' : ''}"></i>`).join('')}</div><div class="ad-sub">Etapa ${n} de ${ETAPAS.length} · desde ${fecha(c.desde)}</div>` : '<span class="ad-sub">Sin etapa registrada</span>';
  }
  const flecha = x => `<button class="btn-icon-sm" data-acc="abrir" data-v="${x.id}" title="Ver detalle" aria-label="Ver detalle"><i class="fa-solid fa-chevron-right"></i></button>`;

  function tabla() {
    const docs = st.tab === 'docs', q = norm(st.q);
    const orden = ['Demorado', 'En trámite', 'Atendido'];
    const l = deDir(docs ? st.docs : st.conv).map(docs ? verDoc : verConv)
      .filter(x => (!st.estado || (st.estado === 'Por revisar' ? x.porRevisar : x.estado === st.estado)) &&
        (!q || norm([x.hoja_ruta, x.origen, x.asunto, x.documento, x.oficina, x.entidad, x.objeto, x.etapa, x.responsable, x.tipo, x.clase].join(' ')).includes(q)))
      .sort((a, b) => docs ? orden.indexOf(a.estado) - orden.indexOf(b.estado) || b.enOficina - a.enOficina
        : a.entidad.localeCompare(b.entidad) || (b.fecha_firma || '9').localeCompare(a.fecha_firma || '9'));
    const fila = (x, celdas) => `<tr><td>${chip(x.estado)}</td>${celdas}<td class="ad-nw">${docs && !x.fecha_atencion && Dir.puedeGrabar(st.dir)
      ? `<button class="btn-icon-sm" data-acc="revise" data-v="${x.id}" title="Revisé el STD y sigue igual" aria-label="Revisé el STD y sigue igual"><i class="fa-solid fa-check"></i></button>` : ''}${flecha(x)}</td></tr>`;
    $('adTabla').innerHTML = !l.length ? '<div class="empty-state">No hay registros para mostrar.</div>' : docs
      ? `<table class="repo-table"><thead><tr><th>Estado</th><th>Hoja de ruta</th><th>Asunto</th><th>Oficina actual</th><th>Inicio</th><th>Fin</th><th>Responsable</th><th title="Última revisión en el STD">Revisado</th><th></th></tr></thead><tbody>
        ${l.map(d => fila(d, `<td class="ad-nw">${e(d.hoja_ruta)}</td><td class="ad-asunto">${e(d.asunto)}<div class="ad-sub">${e([d.origen, [d.tipo, d.documento].filter(Boolean).join(' ')].filter(Boolean).join(' · '))}${clip(d)}</div></td><td>${e(d.oficina)}${d.fecha_atencion ? '' : `<div class="ad-sub">${nDias(d.enOficina)} ahí</div>`}</td><td class="ad-nw">${fecha(d.fecha_ingreso)}<div class="ad-sub">${nDias(d.total)}</div></td><td class="ad-nw">${fecha(d.fecha_atencion)}</td><td>${e(d.responsable)}</td><td class="ad-nw">${d.fecha_atencion ? '—' : d.porRevisar ? `<span class="badge bg-pend">${hace(d.sinRevisar)}</span>` : hace(d.sinRevisar)}</td>`)).join('')}</tbody></table>`
      : `<table class="repo-table"><thead><tr><th>Entidad</th><th>Tipo</th><th>Nombre</th><th>Suscripción</th><th>Fin</th><th>Estado</th><th>Documentos</th><th></th></tr></thead><tbody>
        ${l.map((c, i) => `<tr><td>${i && norm(l[i - 1].entidad) === norm(c.entidad) ? '' : `<b>${e(c.entidad)}</b><div class="ad-sub">${e(c.tipo)}</div>`}</td><td class="ad-nw">${e(c.clase)}</td><td class="ad-asunto">${e(c.objeto)}${c.comp.length ? `<div class="ad-sub">Compromisos: ${c.hechos} de ${c.comp.length}</div>` : ''}</td>${c.enProceso ? `<td colspan="2">${etapaHtml(c)}</td>`
          : `<td class="ad-nw">${fecha(c.fecha_firma)}</td><td class="ad-nw">${fecha(c.fecha_fin)}${c.faltan == null ? '' : `<div class="ad-sub">${c.faltan < 0 ? 'Venció hace ' + nDias(-c.faltan) : 'Faltan ' + nDias(c.faltan)}</div>`}</td>`}<td>${chip(c.estado)}</td><td class="ad-docs">${c.enlaces.map(d => link(d.url, `<i class="fa-solid fa-paperclip"></i> ${e(d.nombre)}`)).join('') || '<span class="ad-sub">Falta</span>'}</td><td>${flecha(c)}</td></tr>`).join('')}</tbody></table>`;
  }

  // ───────────── Convenios con ciudades (Google Sheet del Observatorio) ─────────────
  const titulo = s => String(s || '').toLowerCase().replace(/(^|[\s-])(\p{L})/gu, (_, a, b) => a + b.toUpperCase()).replace(/ De /g, ' de ');
  const iso = f => /^\d{4}-\d{2}-\d{2}$/.test(f || '') ? f : null;
  async function cargarCiudades() {
    if (!st.obs) try { st.obs = JSON.parse(localStorage.getItem(OBS_COPIA)); } catch { /* sin copia guardada */ }
    st.obsError = ''; st.obsCarga = true;
    const repinta = () => { if (st.tab === 'ciudad') pintar(); };
    if (st.obs) repinta();   // la copia sale al instante; el Sheet demora unos segundos
    try {
      const r = await fetch(OBS_URL, { cache: 'no-store', signal: AbortSignal.timeout(30000) });
      if (!r.ok) throw new Error('HTTP ' + r.status);
      const lista = (await r.json()).ciudades;
      if (!Array.isArray(lista) || !lista.length) throw new Error('respuesta sin ciudades');
      st.obs = { t: Date.now(), ciudades: lista.map(c => ({ ciudad: titulo(c.ciudad),
        conv: (c.gestion?.convenios_detalle || []).filter(v => norm(v.tipo) !== 'sin convenio').map(v => ({ tipo: v.tipo, nombre: v.nombre, inicio: iso(v.inicio), fin: iso(v.fin), estado: v.estado || '—', docs: v.documentos || [] })) })) };
      try { localStorage.setItem(OBS_COPIA, JSON.stringify(st.obs)); } catch { /* sin espacio: sigue sin copia */ }
    } catch (err) { console.warn('Convenios con ciudades', err); st.obsError = 'No se pudo leer el Google Sheet.'; }
    st.obsCarga = false;
    repinta();
  }
  // Se respeta el estado del Sheet; solo se avisa si dice "Vigente" y la fecha indica otra cosa
  function verCiudad(v) {
    const faltan = v.fin ? dias(hoy(), v.fin) : null, vig = norm(v.estado) === 'vigente' && faltan != null;
    return { ...v, faltan, ver: vig && faltan < 0 ? 'Por confirmar' : vig && faltan <= DIAS_AVISO ? 'Por vencer' : v.estado };
  }
  const filasCiudad = () => st.obs.ciudades.map(c => ({ ciudad: c.ciudad, conv: c.conv.map(verCiudad) })).sort((a, b) => a.ciudad.localeCompare(b.ciudad));
  function panelCiudades() {
    if (!st.obs) return `<div class="content-feed"><div class="empty-state">${st.obsError ? `${st.obsError} <button class="btn-ghost btn-sm" data-acc="actualizar">Reintentar</button>` : 'Leyendo el Google Sheet…'}</div></div>`;
    const l = filasCiudad(), todos = l.flatMap(c => c.conv), n = s => todos.filter(v => v.ver === s).length, activo = v => ['Vigente', 'Por vencer'].includes(v.ver);
    return `<div class="ad-kpis">
        ${kpi(`${l.filter(c => c.conv.some(activo)).length}/${l.length}`, 'Ciudades con convenio vigente', `${l.filter(c => !c.conv.length).length} sin convenio registrado`)}
        ${kpi(todos.filter(activo).length, 'Convenios vigentes', 'Marco, específicos y adendas')}
        ${kpi(n('Por vencer'), 'Por vencer', `En los próximos ${DIAS_AVISO} días`)}
        ${kpi(n('Por confirmar'), 'Por confirmar', 'Vigentes en el Sheet, con fecha ya pasada')}
      </div>
      <div class="content-feed">
        <div class="feed-header"><span>Convenios con ciudades</span>
          <div class="ad-filtros">
            <input type="search" id="adQ" class="select-small" placeholder="Buscar ciudad…" aria-label="Buscar" value="${e(st.q)}"/>
            <select id="adEstado" class="select-small" aria-label="Estado"><option value="">Actuales</option><option value="*"${st.estado === '*' ? ' selected' : ''}>Todo el historial</option>${ops([...new Set([...todos.map(v => v.ver), 'Sin convenio'])].sort(), st.estado)}</select>
            <button class="btn-ghost btn-sm" data-acc="actualizar" ${st.obsCarga ? 'disabled' : ''}><i class="fa-solid fa-rotate"></i> ${st.obsCarga ? 'Actualizando…' : 'Actualizar'}</button>
          </div>
        </div>
        <div class="ad-tabla" id="adTabla"></div>
        <div class="ad-sub ad-pie">${st.obsError ? `<span class="ad-ojo">${st.obsError} Se muestra la última copia.</span> ` : ''}Datos del Google Sheet del Observatorio, leídos el ${new Date(st.obs.t).toLocaleString('es-PE', { dateStyle: 'short', timeStyle: 'short' })}. Para corregir algo, se cambia en el Sheet.</div>
      </div>`;
  }
  function tablaCiudades() {
    const q = norm(st.q), f = st.estado;
    const l = filasCiudad().map(c => ({ ...c, conv: c.conv.filter(v => f === '*' || (f ? v.ver === f : norm(v.estado) !== 'reemplazado')), vacia: !c.conv.length }))
      .filter(c => (!q || norm(c.ciudad).includes(q)) && (c.conv.length || (c.vacia && ['', '*', 'Sin convenio'].includes(f))));
    const plazo = v => v.faltan == null || !['Vigente', 'Por vencer', 'Por confirmar'].includes(v.ver) ? '' : `<div class="ad-sub${v.faltan < 0 ? ' ad-ojo' : ''}">${v.faltan < 0 ? 'Venció hace ' + nDias(-v.faltan) : 'Faltan ' + nDias(v.faltan)}</div>`;
    $('adTabla').innerHTML = !l.length ? '<div class="empty-state">No hay convenios para mostrar.</div>' : `<table class="repo-table"><thead><tr><th>Ciudad</th><th>Tipo</th><th>Nombre</th><th>Suscripción</th><th>Fin</th><th>Estado</th><th>Documentos</th></tr></thead><tbody>${l.map(c => c.vacia
      ? `<tr><td class="ad-nw"><b>${e(c.ciudad)}</b></td><td colspan="4" class="ad-sub">Sin convenio registrado</td><td>${chip('Sin convenio')}</td><td>—</td></tr>`
      : c.conv.map((v, i) => `<tr><td class="ad-nw">${i ? '' : `<b>${e(c.ciudad)}</b>`}</td><td class="ad-nw">${e(v.tipo)}</td><td class="ad-asunto">${v.nombre ? e(v.nombre) : '<span class="ad-sub">Sin nombre en el Sheet</span>'}</td><td class="ad-nw">${fecha(v.inicio)}</td><td class="ad-nw">${fecha(v.fin)}${plazo(v)}</td><td>${chip(v.ver)}</td><td class="ad-docs">${v.docs.map(d => link(d.url, `<i class="fa-solid fa-paperclip"></i> ${e(d.label || 'Documento')}`)).join('') || '<span class="ad-sub">Falta</span>'}</td></tr>`).join('')).join('')}</tbody></table>`;
  }

  // ───────────── Ficha ─────────────
  const campo = (id, et, html, ancho) => `<div class="form-group${ancho ? ' span2' : ''}"><label for="${id}">${et}</label>${html}</div>`;
  const inp = (id, v, extra = '') => `<input id="${id}" value="${e(v)}" ${extra}/>`;
  const lista = (id, l) => `<datalist id="${id}">${[...new Set(l.filter(Boolean))].sort().map(o => `<option value="${e(o)}">`).join('')}</datalist>`;
  const URLP = 'type="url" pattern="https?://.+" title="Debe empezar con https://"';
  const quitar = ro => ro ? '' : '<button type="button" class="btn-icon-sm" data-acc="quitar" title="Quitar" aria-label="Quitar"><i class="fa-solid fa-xmark"></i></button>';
  const filaComp = (c, ro) => `<div class="form-group ad-fila"><input type="checkbox" ${c.hecho ? 'checked' : ''} ${ro} aria-label="Cumplido"/><input type="text" value="${e(c.texto)}" ${ro} placeholder="Compromiso" aria-label="Compromiso"/>${quitar(ro)}</div>`;
  const filaEnl = (x, ro) => ro ? `<div class="ad-fila">${link(x.url, `<i class="fa-solid fa-paperclip"></i> ${e(x.nombre)}`)}</div>`
    : `<div class="form-group ad-fila"><input type="text" list="adNombres" value="${e(x.nombre)}" placeholder="Nombre" aria-label="Nombre del archivo"/><input ${URLP} value="${e(x.url)}" placeholder="https://…" aria-label="Enlace del archivo"/>${x.url ? link(x.url, '<i class="fa-solid fa-arrow-up-right-from-square" title="Abrir"></i>') : ''}${quitar(ro)}</div>`;
  const bloque = (titulo, id, filas, acc, boton, edita, ayuda) => `<div class="span2"><h3 class="ad-h">${titulo}</h3>${ayuda && edita ? `<p class="ad-sub ad-rev">${ayuda}</p>` : ''}<div id="${id}">${filas || (edita ? '' : '<span class="ad-sub">Sin registros</span>')}</div>${edita ? `<button type="button" class="btn-ghost btn-sm" data-acc="${acc}" data-v="${id}">+ ${boton}</button>` : ''}</div>`;

  // Recorrido (documentos) y proceso (convenios) comparten la misma línea de tiempo
  function linea(x, docs, edita) {
    const abierto = docs ? !x.fecha_atencion : x.enProceso;
    const items = x.pases.map((p, i) => {
      const ult = i === x.pases.length - 1;
      return `<li class="${ult && abierto ? 'ahora' : ''}"><b>${e(docs ? p.oficina : p.etapa)}</b> <span class="ad-sub">${docs ? 'desde ' : ''}${fecha(p.fecha)}${docs ? ' · ' + nDias(p.dias) : ''}${ult && abierto ? ' · está aquí' : ''}</span>
        ${edita ? `<button type="button" class="btn-icon-sm ad-x" data-acc="editarPase" data-v="${p.id}" title="Corregir" aria-label="Corregir este registro"><i class="fa-solid fa-pen"></i></button>` : ''}${edita && (!docs || i) ? `<button type="button" class="btn-icon-sm ad-x" data-acc="quitarPase" data-v="${p.id}" title="Quitar este registro" aria-label="Quitar este registro"><i class="fa-solid fa-xmark"></i></button>` : ''}
        ${p.detalle || p.url ? `<div class="ad-sub">${e(p.detalle)} ${link(p.url, '<i class="fa-solid fa-paperclip"></i> Ver archivo')}</div>` : ''}</li>`;
    }).join('');
    const sig = docs ? '' : ETAPAS[Math.min(ETAPAS.indexOf(x.etapa) + 1, ETAPAS.length - 1)];
    return `<div class="span2"><h3 class="ad-h">${docs ? 'Recorrido' : 'Proceso del convenio'}</h3>
      ${docs && abierto ? `<p class="ad-sub ad-rev">Última revisión en el STD: ${hace(x.sinRevisar).toLowerCase()}. ${edita ? '<button type="button" class="btn-ghost btn-sm" data-acc="revise" data-v="' + x.id + '">Lo revisé, sigue igual</button>' : ''}</p>` : ''}
      <ol class="ad-linea">${items || '<span class="ad-sub">Sin registros</span>'}</ol>
      ${edita ? `<div class="form-group ad-pase">
        ${docs ? '<input id="adPaseOf" list="adOficinas" placeholder="Dirección u oficina donde está" aria-label="Dirección u oficina donde está"/>' : `<select id="adPaseOf" aria-label="Etapa">${ops(ETAPAS, sig)}</select>`}
        <input id="adPaseF" type="date" value="${hoy()}" ${docs ? `min="${x.fecha_ingreso}"` : ''} max="${hoy()}" aria-label="Fecha"/>
        <input id="adPaseD" type="text" placeholder="Detalle: qué se sabe del trámite (opcional)" aria-label="Detalle"/>
        <input id="adPaseU" ${URLP} placeholder="Enlace https://… (opcional)" aria-label="Enlace"/>
        <button type="button" class="btn-ghost" id="adPaseB" data-acc="pase">${docs ? 'Registrar pase' : 'Registrar avance'}</button></div>` : ''}</div>`;
  }

  function abrir(id) {
    const docs = st.tab === 'docs';
    const x = id ? (docs ? verDoc(st.docs.find(d => d.id === id)) : verConv(st.conv.find(c => c.id === id))) : null;
    // Trabajo compartido: edita cualquiera de la dirección; elimina solo quien lo registró
    const gestiona = Dir.puedeGrabar(st.dir);
    const cerrada = docs && !!x?.fecha_atencion;   // atendida: queda como registro hasta que se reabra
    const edita = gestiona && !cerrada;
    const borra = x && gestiona && x.creado_por === currentUser.id;
    const ro = edita ? '' : 'disabled';
    const resp = campo('adResp', 'Responsable', inp('adResp', x ? x.responsable : currentPerfil?.nombre, `list="adPersonas" ${ro}`));
    const archivos = (titulo, id, l, ayuda) => bloque(titulo, id, (l || []).map(y => filaEnl(y, ro)).join(''), 'enlace', 'Enlace', edita, ayuda);
    st.actual = x; st.pase = null;
    $('adTitulo').textContent = x ? (docs ? 'HR ' + x.hoja_ruta : x.entidad) : docs ? 'Nueva hoja de ruta' : 'Nuevo convenio';
    $('adSub').innerHTML = x ? chip(x.estado) + (edita ? '' : ` <span class="ad-sub">${!gestiona ? 'Solo lectura: es de ' + e(x.direccion) + ' y la edita su equipo.' : 'Está cerrada. Para cambiar algo, usa "Reabrir para editar", abajo.'}</span>`) : e(st.dir);
    $('adForm').innerHTML = (docs ? `
      ${campo('adHoja', 'Hoja de ruta *', inp('adHoja', x?.hoja_ruta, `required ${ro}`))}
      ${campo('adOrigen', 'Tipo de HR', `<select id="adOrigen" ${ro}>${ops(ORIGENES, x?.origen)}</select>`)}
      ${campo('adAsunto', 'Asunto *', inp('adAsunto', x?.asunto, `required ${ro}`), 1)}
      ${campo('adTipo', 'Ingresó con', `<select id="adTipo" ${ro}>${ops(TIPOS_DOC, x?.tipo)}</select>`)}
      ${campo('adDoc', 'Número del documento', inp('adDoc', x?.documento, `placeholder="Ej.: N.° 012-2026" ${ro}`))}
      ${campo('adIngreso', 'Fecha de inicio *', inp('adIngreso', x?.fecha_ingreso || hoy(), `type="date" required max="${hoy()}" ${ro}`))}
      ${resp}
      ${archivos('Documentos de ingreso', 'adEnl', x?.enlaces, 'La solicitud y sus anexos: descárgalos del STD, súbelos al Drive y pega aquí el enlace.')}
      ${x ? linea(x, 1, edita) : campo('adOficina', 'Dirección u oficina donde está *', inp('adOficina', '', 'required list="adOficinas"'), 1)}
      ${x ? `${archivos('Documento final', 'adEnlFin', x.finales, 'El documento firmado con el que se atendió y sus anexos.')}
      ${campo('adAtencion', 'Fecha de fin', inp('adAtencion', x.fecha_atencion, `type="date" max="${hoy()}" ${ro}`) + `<span class="ad-sub">${cerrada ? 'Hoja de ruta cerrada.' : 'Cuando salió de la dirección o se atendió. Al guardarla, la HR se cierra como "Atendido".'}</span>`, 1)}` : ''}
      ${lista('adOficinas', st.pases.map(p => p.oficina))}`
    : `
      ${campo('adEntidad', 'Entidad *', inp('adEntidad', x?.entidad, `required list="adEntidades" ${ro}`))}
      ${campo('adTipo', 'Tipo de entidad', `<select id="adTipo" ${ro}>${ops(TIPOS_CONV, x?.tipo)}</select>`)}
      ${campo('adClase', 'Tipo de convenio', inp('adClase', x?.clase || 'Marco', `list="adClases" ${ro}`))}
      ${campo('adObjeto', 'Nombre del convenio *', inp('adObjeto', x?.objeto, `required ${ro}`), 1)}
      ${campo('adFirma', 'Fecha de suscripción', inp('adFirma', x?.fecha_firma, `type="date" max="${hoy()}" ${ro}`) + '<span class="ad-sub">Déjala vacía si todavía está en proceso.</span>')}
      ${campo('adFin', 'Fecha de fin', inp('adFin', x?.fecha_fin, `type="date" ${ro}`))}
      ${resp}
      ${x ? '' : campo('adEtapa', 'Etapa en la que está', `<select id="adEtapa">${ops(ETAPAS)}</select>`)}
      ${archivos('Documentos', 'adEnl', x?.enlaces, 'El convenio firmado, sus adendas y anexos.')}
      ${x && (x.enProceso || x.pases.length) ? linea(x, 0, edita) : ''}
      ${bloque('Compromisos', 'adComp', (x?.comp || []).map(c => filaComp(c, ro)).join(''), 'comp', 'Compromiso', edita)}`) + `
      ${lista('adEntidades', st.conv.map(c => c.entidad))}${lista('adClases', CLASES)}
      ${lista('adPersonas', [...equipoUsuarios, ...st.docs.map(d => d.responsable), ...st.conv.map(c => c.responsable)])}
      ${lista('adNombres', [...TIPOS_DOC.slice(0, -1), 'Anexo', 'Presentación', 'Proyecto de convenio', 'Convenio firmado'])}
      <div class="form-actions span2" style="justify-content:space-between">
        ${borra ? '<button type="button" class="btn-danger" data-acc="borrar"><i class="fa-solid fa-trash"></i> Eliminar</button>' : '<span></span>'}
        <div style="display:flex;gap:8px">${cerrada && gestiona ? '<button type="button" class="btn-ghost" data-acc="reabrir"><i class="fa-solid fa-lock-open"></i> Reabrir para editar</button>' : ''}<button type="button" class="btn-ghost" data-acc="cerrar">${edita ? 'Cancelar' : 'Cerrar'}</button>${edita ? '<button type="submit" class="btn-primary">Guardar</button>' : ''}</div>
      </div>`;
    openModal('adModal');
  }

  // Graba la ficha. Devuelve true si salió bien
  async function grabar() {
    if (!$('adForm').reportValidity()) return false;
    const x = st.actual, docs = st.tab === 'docs', v = id => $(id)?.value.trim() || null;
    const leer = id => [...document.querySelectorAll(`#${id} .ad-fila`)].map(f => ({ nombre: f.children[0].value.trim() || 'Archivo', url: f.children[1].value.trim() })).filter(l => l.url);
    const enlaces = leer('adEnl'), finales = leer('adEnlFin');
    const repetida = docs && deDir(st.docs).find(d => d.id !== x?.id && norm(d.hoja_ruta) === norm(v('adHoja')));
    const mal = docs
      ? (repetida && `La hoja de ruta ${repetida.hoja_ruta} ya está registrada: "${repetida.asunto}".`)
        || (v('adAtencion') && v('adAtencion') < (x?.pases.at(-1)?.fecha || v('adIngreso')) && 'La fecha de fin no puede ser anterior al último pase.')
        || (x?.pases[1] && v('adIngreso') > x.pases[1].fecha && 'La fecha de inicio no puede ser posterior al segundo pase.')
      : (v('adFin') && !v('adFirma') && 'Falta la fecha de suscripción.') || v('adFirma') && v('adFin') && v('adFin') < v('adFirma') && 'La fecha de fin no puede ser anterior a la suscripción.';
    if (mal) { alert(mal); return false; }
    if (docs && v('adAtencion') && !finales.length && !confirm('Todavía no hay documento final adjunto. ¿Cerrar la hoja de ruta de todas formas?')) return false;
    const datos = docs
      ? { hoja_ruta: v('adHoja'), origen: v('adOrigen'), tipo: v('adTipo'), documento: v('adDoc'), asunto: v('adAsunto'), fecha_ingreso: v('adIngreso'), responsable: v('adResp'), fecha_atencion: v('adAtencion'), enlaces, enlaces_final: finales }
      : { entidad: v('adEntidad'), tipo: v('adTipo'), clase: v('adClase'), objeto: v('adObjeto'), fecha_firma: v('adFirma'), fecha_fin: v('adFin'), responsable: v('adResp'), enlaces,
          compromisos: [...document.querySelectorAll('#adComp .ad-fila')].map(f => ({ hecho: f.children[0].checked, texto: f.children[1].value.trim() })).filter(c => c.texto) };
    if (docs && !x) datos.revisado = hoy();
    const t = sb.from(docs ? 'documentos_std' : 'convenios');
    const r = x ? await t.update(datos).eq('id', x.id) : await t.insert({ ...datos, direccion: st.dir, creado_por: currentUser.id }).select().single();
    let error = r.error;
    if (!error && docs && !x) ({ error } = await sb.from('documentos_pases').insert({ documento_id: r.data.id, oficina: v('adOficina'), fecha: datos.fecha_ingreso }));
    if (!error && !docs && !x && !datos.fecha_firma && !datos.fecha_fin) ({ error } = await sb.from('convenios_avances').insert({ convenio_id: r.data.id, etapa: v('adEtapa'), fecha: hoy() }));
    if (!error && docs && x?.pases[0] && x.fecha_ingreso !== datos.fecha_ingreso) ({ error } = await sb.from('documentos_pases').update({ fecha: datos.fecha_ingreso }).eq('id', x.pases[0].id));
    if (error) { alert('No se pudo guardar: ' + error.message); return false; }
    return true;
  }
  async function reabrir() { const id = st.actual.id; await mostrar(st.dir); abrir(id); }

  const agregar = (id, html) => { $(id).insertAdjacentHTML('beforeend', html); $(id).lastElementChild.querySelector('input:not([type=checkbox])').focus(); };
  const ACC = {
    tab: v => { st.tab = v; st.estado = ''; st.q = ''; pintar(); },
    nuevo: () => abrir(null),
    abrir: v => abrir(Number(v)),
    cerrar: () => closeModal('adModal'),
    comp: () => agregar('adComp', filaComp({ texto: '' }, '')),
    enlace: v => agregar(v, filaEnl({}, '')),
    quitar: (v, b) => b.closest('.ad-fila').remove(),
    actualizar: () => cargarCiudades(),
    revise: async (v, b) => {
      const enFicha = !!b.closest('#adModal');
      if (enFicha && !await grabar()) return;
      const { error } = await sb.from('documentos_std').update({ revisado: hoy() }).eq('id', Number(v));
      if (error) { alert('No se pudo guardar: ' + error.message); return; }
      enFicha ? reabrir() : mostrar(st.dir);
    },
    pase: async () => {
      const docs = st.tab === 'docs', lugar = $('adPaseOf').value.trim(), f = $('adPaseF').value, detalle = $('adPaseD').value.trim() || null, url = $('adPaseU').value.trim() || null;
      if (!lugar || !f) { $(lugar ? 'adPaseF' : 'adPaseOf').focus(); return; }
      if (!await grabar()) return;   // no perder lo que se haya escrito en la ficha
      const ed = st.pase, dato = { [docs ? 'oficina' : 'etapa']: lugar, detalle, url, ...(ed?.primero ? {} : { fecha: f }) };
      const { error } = ed ? await sb.from(docs ? 'documentos_pases' : 'convenios_avances').update(dato).eq('id', ed.id)
        : docs ? await sb.from('documentos_pases').insert({ documento_id: st.actual.id, oficina: lugar, fecha: f, detalle, url })
        : await sb.from('convenios_avances').insert({ convenio_id: st.actual.id, etapa: lugar, fecha: f, detalle, url });
      if (error) { alert('No se pudo registrar: ' + error.message); return; }
      if (docs) await sb.from('documentos_std').update({ revisado: hoy() }).eq('id', st.actual.id);
      reabrir();
    },
    editarPase: v => {   // carga el registro en los campos de abajo para corregirlo
      const docs = st.tab === 'docs', i = st.actual.pases.findIndex(p => p.id === Number(v)), p = st.actual.pases[i];
      st.pase = { id: p.id, primero: docs && !i };
      $('adPaseOf').value = docs ? p.oficina : p.etapa; $('adPaseF').value = p.fecha; $('adPaseD').value = p.detalle || ''; $('adPaseU').value = p.url || '';
      $('adPaseF').disabled = st.pase.primero; $('adPaseF').title = st.pase.primero ? 'Se cambia en "Fecha de inicio"' : '';
      $('adPaseB').textContent = 'Guardar corrección';
      $('adPaseOf').focus();
    },
    reabrir: async () => {
      if (!confirm('¿Reabrir la hoja de ruta? Se borra la fecha de fin y vuelve a "En trámite".')) return;
      const { error } = await sb.from('documentos_std').update({ fecha_atencion: null, revisado: hoy() }).eq('id', st.actual.id);
      if (error) { alert('No se pudo reabrir: ' + error.message); return; }
      reabrir();
    },
    quitarPase: async v => {
      if (!confirm('¿Quitar este registro del recorrido?') || !await grabar()) return;
      const { error } = await sb.from(st.tab === 'docs' ? 'documentos_pases' : 'convenios_avances').delete().eq('id', Number(v));
      if (error) { alert('No se pudo quitar: ' + error.message); return; }
      reabrir();
    },
    borrar: async () => {
      const x = st.actual, docs = st.tab === 'docs';
      if (!confirm(`¿Eliminar "${docs ? x.hoja_ruta : x.entidad}"? Esta acción no se puede deshacer.`)) return;
      const h = docs ? await sb.from('documentos_pases').delete().eq('documento_id', x.id) : await sb.from('convenios_avances').delete().eq('convenio_id', x.id);
      const error = h.error || (await sb.from(docs ? 'documentos_std' : 'convenios').delete().eq('id', x.id)).error;
      if (error) { alert('No se pudo eliminar: ' + error.message); return; }
      closeModal('adModal');
      mostrar(st.dir);
    },
  };
  const clic = ev => { const b = ev.target.closest('[data-acc]'); if (b) ACC[b.dataset.acc](b.dataset.v, b); };

  window.Administrativo = { disponible: !!window.DEMO, mostrar };
  if (!window.DEMO) return;

  document.body.insertAdjacentHTML('beforeend', `<div class="modal" id="adModal" aria-hidden="true"><div class="modalCard" role="dialog" aria-labelledby="adTitulo">
    <div class="modalHead"><div><div class="modalTitle" id="adTitulo"></div><div id="adSub" style="margin-top:4px;font-size:12px"></div></div>
    <button class="btn-close" data-acc="cerrar" aria-label="Cerrar"><i class="fa-solid fa-xmark"></i></button></div>
    <div class="modalBody"><form id="adForm" class="form-grid"></form></div></div></div>`);
  $('adModal').addEventListener('click', clic);
  $('adForm').addEventListener('submit', async ev => { ev.preventDefault(); if (await grabar()) { closeModal('adModal'); mostrar(st.dir); } });
  $('adForm').addEventListener('input', ev => {
    if (ev.target.id === 'adFirma' && $('adEtapa')) $('adEtapa').closest('.form-group').style.visibility = ev.target.value ? 'hidden' : '';   // firmado: ya no tiene etapa
  });
  $('adminPanel').addEventListener('click', clic);
  $('adminPanel').addEventListener('input', ev => {
    if (ev.target.id === 'adQ') st.q = ev.target.value;
    if (ev.target.id === 'adEstado') st.estado = ev.target.value;
    st.tab === 'ciudad' ? tablaCiudades() : tabla();
  });
  const css = document.createElement('style');
  css.textContent = `
    .ad-tab { display:inline-flex; align-items:center; gap:8px; height:36px; padding:0 16px; border-radius:999px; border:1px solid var(--line); background:var(--surface); color:var(--text); font:inherit; font-size:14px; font-weight:500; cursor:pointer; }
    .ad-tab:hover { background:var(--hover); }
    .ad-tab[aria-pressed="true"] { background:var(--primary-soft); border-color:transparent; color:var(--primary-ink); }
    .ad-kpis { display:grid; grid-template-columns:repeat(auto-fit,minmax(170px,1fr)); gap:12px; margin-bottom:16px; }
    .ad-sub { font-size:12px; color:var(--text-2); }
    .ad-filtros { display:flex; gap:8px; flex-wrap:wrap; align-items:center; }
    .ad-tabla { overflow-x:auto; }
    .ad-nw { white-space:nowrap; font-variant-numeric:tabular-nums; }
    .content-feed.ad-oficinas { min-height:0; padding:16px 20px; margin-top:16px; }
    #adForm > .span2 { grid-column:1 / -1; }
    @media (max-width:600px) { .ad-of { grid-template-columns:1fr auto !important; gap:4px 12px !important; } .ad-pista { grid-column:1 / -1; grid-row:2; } }
    .ad-oficinas h3, .ad-h { font-size:14px; font-weight:500; margin:0 0 10px; color:var(--text); }
    .ad-of { display:grid; grid-template-columns:minmax(110px,220px) 1fr 64px; gap:12px; align-items:center; font-size:13px; padding:4px 0; color:var(--text); }
    .ad-of b { font-weight:500; text-align:right; font-variant-numeric:tabular-nums; }
    .ad-pista { height:8px; border-radius:4px; background:var(--line-soft); overflow:hidden; }
    .ad-pista div { height:100%; border-radius:4px; background:var(--primary); }
    .ad-linea { list-style:none; margin:0 0 12px; padding:0; font-size:13px; color:var(--text); }
    .ad-linea li { position:relative; padding:0 0 12px 20px; border-left:2px solid var(--line); margin-left:5px; }
    .ad-linea li:last-child { border-left-color:transparent; padding-bottom:0; }
    .ad-linea li::before { content:""; position:absolute; left:-6px; top:4px; width:10px; height:10px; border-radius:50%; background:var(--line-strong); }
    .ad-linea li.ahora::before { background:var(--primary); }
    .ad-linea b { font-weight:500; }
    .ad-asunto { min-width:180px; }
    #adTabla th, #adTabla td { padding-left:10px; padding-right:10px; }
    .ad-x { width:24px; height:24px; vertical-align:middle; }
    .ad-rev { margin:0 0 12px; }
    #adModal .modalCard { max-width:760px; }
    #adForm .ad-fila { display:flex; flex-direction:row; align-items:center; gap:10px; margin-bottom:8px; font-size:13px; }
    .ad-fila input[type="checkbox"] { width:18px; height:18px; flex-shrink:0; accent-color:var(--primary); }
    .ad-fila input:not([type="checkbox"]) { flex:1 1 0; min-width:0; } .ad-fila input[type="url"] { flex-grow:2; }
    #adForm .ad-pase { display:grid; grid-template-columns:1fr 1fr; gap:8px; } .ad-pase button { justify-self:start; }
    #adForm a, .ad-tabla a { color:var(--primary-ink); }
    .ad-pasos { display:flex; gap:3px; margin:6px 0 4px; } .ad-pasos i { width:22px; height:4px; border-radius:2px; background:var(--line); } .ad-pasos i.si { background:var(--primary); }
    .ad-ojo { color:var(--warn); } .ad-docs a { display:block; white-space:nowrap; } .ad-pie { padding:10px 20px; }
    @media (max-width:600px) { #adForm .ad-pase { grid-template-columns:1fr; } }`;
  document.head.appendChild(css);
})();
