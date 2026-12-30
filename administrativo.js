/* =============================================
   PLATAFORMA DFPM — Pestaña "Administrativo": Documentos STD y Convenios
   EN DISEÑO: solo se muestra en la demo local. Falta cerrar los campos y crear las tablas
   (documentos_std, documentos_pases, convenios) con sus reglas en Supabase.
   ============================================= */
(function () {
  // Supuestos por confirmar con el equipo
  const DIAS_DEMORA = 10;   // días calendario en una misma oficina para marcarlo "Demorado"
  const DIAS_AVISO  = 60;   // días antes del vencimiento para marcar un convenio "Por vencer"

  const TIPOS_DOC  = ['Oficio', 'Informe', 'Memorando', 'Carta', 'Otro'];
  const TIPOS_CONV = ['Universidad', 'Cooperante', 'Municipalidad', 'Entidad pública', 'Otro'];

  const st = { tab: 'docs', dir: '', docs: [], pases: [], conv: [], estado: '', q: '', actual: null };
  const $ = id => document.getElementById(id);
  const e = s => String(s ?? '').replace(/[&<>"']/g, c => '&#' + c.charCodeAt(0) + ';');
  const hoy = () => new Date().toLocaleDateString('sv');
  const dias = (a, b) => Math.round((new Date(b + 'T00:00:00') - new Date(a + 'T00:00:00')) / 864e5);
  const fecha = f => f ? f.split('-').reverse().join('/') : '—';
  const nDias = n => n === 1 ? '1 día' : n + ' días';
  const ops = (l, v) => l.map(x => `<option${x === v ? ' selected' : ''}>${e(x)}</option>`).join('');

  // ───────────── Cálculos ─────────────
  // Cada pase dura hasta el siguiente; el último, hasta hoy o hasta que se atendió
  function verDoc(d) {
    const ps = st.pases.filter(p => p.documento_id === d.id).sort((a, b) => a.fecha.localeCompare(b.fecha) || a.id - b.id);
    const fin = d.fecha_atencion || hoy();
    const pases = ps.map((p, i) => ({ ...p, dias: Math.max(0, dias(p.fecha, ps[i + 1]?.fecha || fin)), ultimo: i === ps.length - 1 }));
    const ult = pases[pases.length - 1];
    const estado = d.fecha_atencion ? 'Atendido' : (ult?.dias || 0) > DIAS_DEMORA ? 'Demorado' : 'En trámite';
    return { ...d, pases, oficina: ult?.oficina || '—', enOficina: ult?.dias || 0, total: Math.max(0, dias(d.fecha_ingreso, fin)), estado };
  }
  function verConv(c) {
    const faltan = c.fecha_fin ? dias(hoy(), c.fecha_fin) : null;
    const estado = !c.fecha_firma ? 'En trámite' : faltan == null ? 'Vigente' : faltan < 0 ? 'Vencido' : faltan <= DIAS_AVISO ? 'Por vencer' : 'Vigente';
    const comp = c.compromisos || [];
    return { ...c, faltan, estado, comp, hechos: comp.filter(x => x.hecho).length };
  }
  const CLASE = { 'Atendido':'bg-comp', 'Vigente':'bg-comp', 'En trámite':'bg-proc', 'Por vencer':'bg-pend', 'Demorado':'bg-block', 'Vencido':'bg-block' };
  const chip = s => `<span class="badge ${CLASE[s]}">${s}</span>`;

  // ───────────── Carga y dibujo ─────────────
  async function mostrar(dir) {
    st.dir = dir;
    const r = await Promise.all(['documentos_std', 'documentos_pases', 'convenios'].map(t => sb.from(t).select('*')));
    if (st.dir !== dir) return;   // cambió de dirección mientras cargaba
    const err = r.find(x => x.error);
    if (err) { $('adminPanel').innerHTML = `<div class="empty-state">No se pudo cargar: ${e(err.error.message)}</div>`; return; }
    st.docs = r[0].data; st.pases = r[1].data; st.conv = r[2].data;
    pintar();
  }

  function pintar() {
    const docs = st.tab === 'docs';
    const oculto = docs && !Dir.veInterno(st.dir);
    const puede = Dir.puedeGrabar(st.dir);
    $('adminPanel').innerHTML = `
      <div class="category-tabs" role="group" aria-label="Sección administrativa">
        <button class="ad-tab" data-acc="tab" data-v="docs" aria-pressed="${docs}"><i class="fa-solid fa-file-signature"></i> Documentos STD</button>
        <button class="ad-tab" data-acc="tab" data-v="conv" aria-pressed="${!docs}"><i class="fa-solid fa-handshake"></i> Convenios</button>
      </div>
      ${oculto ? `<div class="content-feed"><div class="empty-state"><i class="fa-solid fa-lock"></i> Los documentos STD de ${e(st.dir)} solo los ve su equipo.</div></div>`
      : `${docs ? kpisDocs() : kpisConv()}
      <div class="content-feed">
        <div class="feed-header">
          <span>${docs ? 'Documentos STD' : 'Convenios'} ${puede ? '' : Dir.chipSoloLectura()}</span>
          <div class="ad-filtros">
            <input type="search" id="adQ" class="select-small" placeholder="Buscar…" aria-label="Buscar" value="${e(st.q)}"/>
            <select id="adEstado" class="select-small" aria-label="Estado"><option value="">Todos los estados</option>${ops(docs ? ['En trámite', 'Demorado', 'Atendido'] : ['En trámite', 'Vigente', 'Por vencer', 'Vencido'], st.estado)}</select>
            ${puede ? `<button class="btn-primary btn-sm" data-acc="nuevo">+ ${docs ? 'Documento' : 'Convenio'}</button>` : ''}
          </div>
        </div>
        <div class="ad-tabla" id="adTabla"></div>
      </div>`}`;
    if (!oculto) tabla();
  }

  const kpi = (n, t, sub) => `<div class="kpi-card"><div class="kpi-lbl">${t}</div><div class="kpi-val">${n}</div><div class="ad-sub">${sub}</div></div>`;
  const deDir = l => l.filter(x => x.direccion === st.dir);
  const cuenta = (l, s) => l.filter(x => x.estado === s).length;

  function kpisDocs() {
    const l = deDir(st.docs).map(verDoc), at = l.filter(d => d.estado === 'Atendido');
    const prom = at.length ? nDias(Math.round(at.reduce((s, d) => s + d.total, 0) / at.length)) : '—';
    const of = {};
    l.forEach(d => d.pases.forEach(p => { (of[p.oficina] ||= []).push(p.dias); }));
    const top = Object.entries(of).map(([o, v]) => [o, Math.round(v.reduce((a, b) => a + b, 0) / v.length)]).sort((a, b) => b[1] - a[1]).slice(0, 5);
    const max = Math.max(1, ...top.map(t => t[1]));
    return `<div class="ad-kpis">
        ${kpi(l.length - at.length, 'Sin atender', 'En trámite y demorados')}
        ${kpi(cuenta(l, 'Demorado'), 'Demorados', `Más de ${DIAS_DEMORA} días en una oficina`)}
        ${kpi(at.length, 'Atendidos', 'Trámite terminado')}
        ${kpi(prom, 'Tiempo promedio', 'De ingreso a atención')}
      </div>
      ${top.length ? `<div class="content-feed ad-oficinas"><h3>Días promedio por oficina</h3>${top.map(([o, n]) =>
        `<div class="ad-of"><span>${e(o)}</span><div class="ad-pista"><div style="width:${n / max * 100}%"></div></div><b>${nDias(n)}</b></div>`).join('')}</div>` : ''}`;
  }
  function kpisConv() {
    const l = deDir(st.conv).map(verConv), c = l.flatMap(x => x.comp);
    return `<div class="ad-kpis">
      ${kpi(cuenta(l, 'Vigente') + cuenta(l, 'Por vencer'), 'Vigentes', 'Firmados y dentro de plazo')}
      ${kpi(cuenta(l, 'Por vencer'), 'Por vencer', `En los próximos ${DIAS_AVISO} días`)}
      ${kpi(cuenta(l, 'En trámite'), 'En trámite', 'Todavía sin firma')}
      ${kpi(`${c.filter(x => x.hecho).length}/${c.length}`, 'Compromisos', 'Cumplidos del total')}
    </div>`;
  }

  function tabla() {
    const docs = st.tab === 'docs', q = st.q.toLowerCase().trim();
    const orden = ['Demorado', 'Vencido', 'Por vencer', 'En trámite', 'Vigente', 'Atendido'];
    const l = deDir(docs ? st.docs : st.conv).map(docs ? verDoc : verConv)
      .filter(x => (!st.estado || x.estado === st.estado) &&
        (!q || [x.hoja_ruta, x.asunto, x.oficina, x.entidad, x.objeto, x.responsable, x.tipo].join(' ').toLowerCase().includes(q)))
      .sort((a, b) => orden.indexOf(a.estado) - orden.indexOf(b.estado) || (docs ? b.enOficina - a.enOficina : (a.faltan ?? 1e6) - (b.faltan ?? 1e6)));
    const fila = (x, celdas) => `<tr><td>${chip(x.estado)}</td>${celdas}<td><button class="btn-icon-sm" data-acc="abrir" data-v="${x.id}" title="Ver detalle" aria-label="Ver detalle"><i class="fa-solid fa-chevron-right"></i></button></td></tr>`;
    $('adTabla').innerHTML = !l.length ? '<div class="empty-state">No hay registros para mostrar.</div>' : docs
      ? `<table class="repo-table"><thead><tr><th>Estado</th><th>Hoja de ruta</th><th>Asunto</th><th>Oficina actual</th><th>En la oficina</th><th>Total</th><th>Responsable</th><th></th></tr></thead><tbody>
        ${l.map(d => fila(d, `<td class="ad-nw">${e(d.hoja_ruta)}</td><td>${e(d.asunto)}<div class="ad-sub">${e(d.tipo)} · ingresó ${fecha(d.fecha_ingreso)}</div></td><td>${e(d.oficina)}</td><td class="ad-nw">${d.estado === 'Atendido' ? '—' : nDias(d.enOficina)}</td><td class="ad-nw">${nDias(d.total)}</td><td>${e(d.responsable)}</td>`)).join('')}</tbody></table>`
      : `<table class="repo-table"><thead><tr><th>Estado</th><th>Entidad</th><th>Objeto</th><th>Vigencia</th><th>Compromisos</th><th>Responsable</th><th></th></tr></thead><tbody>
        ${l.map(c => fila(c, `<td>${e(c.entidad)}<div class="ad-sub">${e(c.tipo)}</div></td><td>${e(c.objeto)}</td><td class="ad-nw">${c.fecha_firma ? `${fecha(c.fecha_firma)} al ${fecha(c.fecha_fin)}` : 'Sin firmar'}${c.fecha_firma && c.faltan != null ? `<div class="ad-sub">${c.faltan < 0 ? 'Venció hace ' + nDias(-c.faltan) : 'Faltan ' + nDias(c.faltan)}</div>` : ''}</td><td class="ad-nw">${c.hechos} de ${c.comp.length}</td><td>${e(c.responsable)}</td>`)).join('')}</tbody></table>`;
  }

  // ───────────── Ficha ─────────────
  const campo = (id, et, html, ancho) => `<div class="form-group${ancho ? ' span2' : ''}"><label for="${id}">${et}</label>${html}</div>`;
  const inp = (id, v, extra = '') => `<input id="${id}" value="${e(v)}" ${extra}/>`;

  function abrir(id) {
    const docs = st.tab === 'docs';
    const x = id ? (docs ? verDoc(st.docs.find(d => d.id === id)) : verConv(st.conv.find(c => c.id === id))) : null;
    const edita = x ? Dir.puedeGestionar(st.dir, x.creado_por) : true;
    const borra = x && Dir.puedeBorrar(st.dir, x.creado_por);
    const ro = edita ? '' : 'disabled';
    st.actual = x;
    $('adTitulo').textContent = x ? (docs ? x.hoja_ruta : x.entidad) : docs ? 'Nuevo documento' : 'Nuevo convenio';
    $('adSub').innerHTML = x ? chip(x.estado) : e(st.dir);
    $('adForm').innerHTML = (docs ? `
      ${campo('adHoja', 'Hoja de ruta *', inp('adHoja', x?.hoja_ruta, `required ${ro}`))}
      ${campo('adTipo', 'Tipo', `<select id="adTipo" ${ro}>${ops(TIPOS_DOC, x?.tipo)}</select>`)}
      ${campo('adAsunto', 'Asunto *', inp('adAsunto', x?.asunto, `required ${ro}`), 1)}
      ${campo('adIngreso', 'Fecha de ingreso *', inp('adIngreso', x?.fecha_ingreso || hoy(), `type="date" required max="${hoy()}" ${ro}`))}
      ${campo('adResp', 'Responsable', inp('adResp', x?.responsable, ro))}
      ${x ? campo('adAtencion', 'Fecha de atención (vacío = sigue en trámite)', inp('adAtencion', x.fecha_atencion, `type="date" max="${hoy()}" ${ro}`), 1)
          : campo('adOficina', 'Oficina donde está *', inp('adOficina', '', 'required list="adOficinas"'), 1)}
      ${x ? `<div class="span2"><h3 class="ad-h">Recorrido</h3><ol class="ad-linea">${x.pases.map(p =>
          `<li class="${p.ultimo && !x.fecha_atencion ? 'ahora' : ''}"><b>${e(p.oficina)}</b> <span class="ad-sub">desde ${fecha(p.fecha)} · ${nDias(p.dias)}${p.ultimo && !x.fecha_atencion ? ' · está aquí' : ''}</span></li>`).join('')}</ol>
          ${edita && !x.fecha_atencion ? `<div class="form-group ad-pase"><input id="adPaseOf" list="adOficinas" placeholder="Pasó a la oficina…" aria-label="Oficina a la que pasó"/><input id="adPaseF" type="date" value="${hoy()}" min="${x.pases.at(-1)?.fecha || ''}" max="${hoy()}" aria-label="Fecha del pase"/><button type="button" class="btn-ghost" data-acc="pase">Registrar pase</button></div>` : ''}</div>` : ''}
      <datalist id="adOficinas">${[...new Set(st.pases.map(p => p.oficina))].sort().map(o => `<option value="${e(o)}">`).join('')}</datalist>`
    : `
      ${campo('adEntidad', 'Entidad *', inp('adEntidad', x?.entidad, `required ${ro}`))}
      ${campo('adTipo', 'Tipo', `<select id="adTipo" ${ro}>${ops(TIPOS_CONV, x?.tipo)}</select>`)}
      ${campo('adObjeto', 'Objeto *', inp('adObjeto', x?.objeto, `required ${ro}`), 1)}
      ${campo('adFirma', 'Fecha de firma (vacío = en trámite)', inp('adFirma', x?.fecha_firma, `type="date" ${ro}`))}
      ${campo('adFin', 'Fecha de vencimiento', inp('adFin', x?.fecha_fin, `type="date" ${ro}`))}
      ${campo('adResp', 'Responsable', inp('adResp', x?.responsable, ro), 1)}
      <div class="span2"><h3 class="ad-h">Compromisos</h3><div id="adComp">${(x?.comp || []).map(c => filaComp(c, ro)).join('')}</div>
        ${edita ? '<button type="button" class="btn-ghost btn-sm" data-acc="comp">+ Compromiso</button>' : ''}</div>`) + `
      <div class="form-actions span2" style="justify-content:space-between">
        ${borra ? '<button type="button" class="btn-danger" data-acc="borrar"><i class="fa-solid fa-trash"></i> Eliminar</button>' : '<span></span>'}
        <div style="display:flex;gap:8px"><button type="button" class="btn-ghost" data-acc="cerrar">${edita ? 'Cancelar' : 'Cerrar'}</button>${edita ? '<button type="submit" class="btn-primary">Guardar</button>' : ''}</div>
      </div>`;
    openModal('adModal');
  }
  const filaComp = (c, ro) => `<div class="form-group ad-comp"><input type="checkbox" ${c.hecho ? 'checked' : ''} ${ro} aria-label="Cumplido"/><input type="text" value="${e(c.texto)}" ${ro} placeholder="Compromiso" aria-label="Compromiso"/></div>`;

  async function guardar(ev) {
    ev.preventDefault();
    const x = st.actual, docs = st.tab === 'docs', v = id => $(id)?.value.trim() || null;
    const mal = docs
      ? (v('adAtencion') && v('adAtencion') < (x?.pases.at(-1)?.fecha || v('adIngreso')) && 'La fecha de atención no puede ser anterior al último pase.')
        || (x?.pases[1] && v('adIngreso') > x.pases[1].fecha && 'La fecha de ingreso no puede ser posterior al segundo pase.')
      : v('adFirma') && v('adFin') && v('adFin') < v('adFirma') && 'El vencimiento no puede ser anterior a la firma.';
    if (mal) { alert(mal); return; }
    const datos = docs
      ? { hoja_ruta: v('adHoja'), tipo: v('adTipo'), asunto: v('adAsunto'), fecha_ingreso: v('adIngreso'), responsable: v('adResp'), fecha_atencion: v('adAtencion') }
      : { entidad: v('adEntidad'), tipo: v('adTipo'), objeto: v('adObjeto'), fecha_firma: v('adFirma'), fecha_fin: v('adFin'), responsable: v('adResp'),
          compromisos: [...document.querySelectorAll('#adComp .ad-comp')].map(f => ({ hecho: f.children[0].checked, texto: f.children[1].value.trim() })).filter(c => c.texto) };
    const t = sb.from(docs ? 'documentos_std' : 'convenios');
    const r = x ? await t.update(datos).eq('id', x.id) : await t.insert({ ...datos, direccion: st.dir, creado_por: currentUser.id }).select().single();
    let error = r.error;
    if (!error && docs && !x) ({ error } = await sb.from('documentos_pases').insert({ documento_id: r.data.id, oficina: v('adOficina'), fecha: datos.fecha_ingreso }));
    if (!error && docs && x?.pases[0] && x.fecha_ingreso !== datos.fecha_ingreso) ({ error } = await sb.from('documentos_pases').update({ fecha: datos.fecha_ingreso }).eq('id', x.pases[0].id));
    if (error) { alert('No se pudo guardar: ' + error.message); return; }
    closeModal('adModal');
    mostrar(st.dir);
  }

  const ACC = {
    tab: v => { st.tab = v; st.estado = ''; st.q = ''; pintar(); },
    nuevo: () => abrir(null),
    abrir: v => abrir(Number(v)),
    cerrar: () => closeModal('adModal'),
    comp: () => { $('adComp').insertAdjacentHTML('beforeend', filaComp({ texto: '' }, '')); $('adComp').lastElementChild.children[1].focus(); },
    pase: async () => {
      const oficina = $('adPaseOf').value.trim(), f = $('adPaseF');
      if (!oficina || !f.value) { $('adPaseOf').focus(); return; }
      if (!f.checkValidity()) { alert('La fecha debe estar entre el último pase y hoy.'); return; }
      const { error } = await sb.from('documentos_pases').insert({ documento_id: st.actual.id, oficina, fecha: f.value });
      if (error) { alert('No se pudo registrar: ' + error.message); return; }
      const id = st.actual.id;
      await mostrar(st.dir);
      abrir(id);
    },
    borrar: async () => {
      const x = st.actual, docs = st.tab === 'docs';
      if (!confirm(`¿Eliminar "${docs ? x.hoja_ruta : x.entidad}"? Esta acción no se puede deshacer.`)) return;
      if (docs) await sb.from('documentos_pases').delete().eq('documento_id', x.id);
      const { error } = await sb.from(docs ? 'documentos_std' : 'convenios').delete().eq('id', x.id);
      if (error) { alert('No se pudo eliminar: ' + error.message); return; }
      closeModal('adModal');
      mostrar(st.dir);
    },
  };
  const clic = ev => { const b = ev.target.closest('[data-acc]'); if (b) ACC[b.dataset.acc](b.dataset.v); };

  window.Administrativo = { disponible: !!window.DEMO, mostrar };
  if (!window.DEMO) return;

  document.body.insertAdjacentHTML('beforeend', `<div class="modal" id="adModal" aria-hidden="true"><div class="modalCard" role="dialog" aria-labelledby="adTitulo">
    <div class="modalHead"><div><div class="modalTitle" id="adTitulo"></div><div id="adSub" style="margin-top:4px;font-size:12px"></div></div>
    <button class="btn-close" data-acc="cerrar" aria-label="Cerrar"><i class="fa-solid fa-xmark"></i></button></div>
    <div class="modalBody"><form id="adForm" class="form-grid"></form></div></div></div>`);
  $('adModal').addEventListener('click', clic);
  $('adForm').addEventListener('submit', guardar);
  $('adminPanel').addEventListener('click', clic);
  $('adminPanel').addEventListener('input', ev => {
    if (ev.target.id === 'adQ') st.q = ev.target.value;
    if (ev.target.id === 'adEstado') st.estado = ev.target.value;
    tabla();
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
    .content-feed.ad-oficinas { min-height:0; padding:16px 20px; margin-bottom:16px; }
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
    #adForm .ad-pase, #adForm .ad-comp { flex-direction:row; align-items:center; }
    .ad-pase { display:flex; gap:8px; flex-wrap:wrap; } .ad-pase input:first-child { flex:1 1 180px; } .ad-pase input[type="date"] { flex:0 1 150px; }
    .ad-comp { display:flex; gap:10px; align-items:center; margin-bottom:8px; } .ad-comp input[type="checkbox"] { width:18px; height:18px; flex-shrink:0; accent-color:var(--primary); } .ad-comp input[type="text"] { flex:1; }`;
  document.head.appendChild(css);
})();
