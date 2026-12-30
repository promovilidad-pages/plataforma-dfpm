/* =============================================
   PLATAFORMA DFPM — Mi espacio
   Vista personal para admin, director y técnico (el rol poi no entra a index.html).
   Pestañas:
   - Mis ciudades (fase 2): elegir/soltar ciudades y su ayuda memoria (es de la ciudad:
     pasa al siguiente responsable). Tomar/soltar usa tomar_ciudad / soltar_ciudad de Supabase.
   - Notas (fase 3): bloc personal; texto libre o lista con casillas. Solo las ve su dueño
     (lo garantiza la regla RLS de la tabla notas, ni el admin las ve).
   Ver supabase/mi_espacio.sql. Usa `sb` (app.js) y AyudaMemoria.abrirCiudad (ayuda-memoria.js).
   Uso: MiEspacio.cargar()  (lo llama switchView('miespacio') en app.js)
   ============================================= */
(function () {
  'use strict';

  // Recordar la pestaña (Mis ciudades / Notas / Agenda) al recargar la página
  const TABS = ['ciudades', 'notas', 'agenda'];
  let tabGuardada = null;
  try { tabGuardada = sessionStorage.getItem('dfpm-miespacio-tab'); } catch (e) {}

  const st = {
    tab: TABS.includes(tabGuardada) ? tabGuardada : 'ciudades',
    usuario: null, rol: null,
    // ciudades
    ciudades: [], nombres: {}, filtro: '', soloLibres: false,
    usuariosAsignables: [],   // solo admin: usuarios activos que pueden tener ciudades
    // notas
    notas: [], notasCargadas: false, edit: null,   // edit = { id|null, tipo, titulo, contenido, items[] }
    // agenda
    agMes: null,         // Date: día 1 del mes que se ve
    agDia: null,         // 'YYYY-MM-DD' seleccionado
    agEntradas: [],      // entradas del rango visible del calendario
    agProximos: [],      // próximas (desde mañana)
    agCargada: false,
    agEdit: null,        // { id|null, fecha, hora, titulo, lugar, notas }
    ocupado: false,
  };

  // Fechas en hora local (sin pasar por UTC)
  const pad = n => String(n).padStart(2, '0');
  const isoLocal = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  const hoyISO = () => isoLocal(new Date());
  const desdeISO = s => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); };
  const MESES = ['enero','febrero','marzo','abril','mayo','junio','julio','agosto','septiembre','octubre','noviembre','diciembre'];
  const DIAS_CORTOS = ['Lun','Mar','Mié','Jue','Vie','Sáb','Dom'];
  const fmtDiaLargo = s => {
    const d = desdeISO(s);
    const t = d.toLocaleDateString('es-PE', { weekday: 'long', day: 'numeric', month: 'long' });
    return t.charAt(0).toUpperCase() + t.slice(1);
  };
  const fmtHora = h => h ? h.slice(0, 5) : '';
  const esEnlace = s => /^https?:\/\//i.test(String(s || '').trim());

  const esc = s => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  const norm = s => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
  const fmtFecha = iso => {
    if (!iso) return '';
    const d = new Date(iso);
    return d.toLocaleDateString('es-PE', { day: '2-digit', month: 'short' }) + ' ' +
           d.toLocaleTimeString('es-PE', { hour: '2-digit', minute: '2-digit' });
  };

  function inyectarEstilos() {
    if (document.getElementById('meEstilos')) return;
    const css = `
.me-tabs{display:flex;gap:4px;padding:10px 20px 0;border-bottom:1px solid var(--line,#dadce0)}
.me-tab{border:none;background:none;font-family:inherit;font-size:14px;font-weight:500;color:var(--text-2,#5f6368);padding:10px 14px;border-bottom:3px solid transparent;cursor:pointer;display:inline-flex;gap:7px;align-items:center}
.me-tab:hover{color:var(--text,#202124)}
.me-tab.activa{color:var(--primary-ink,#1967d2);border-bottom-color:var(--primary,#1a73e8)}
.me-wrap{padding:20px;display:flex;flex-direction:column;gap:24px}
.me-intro{font-size:13.5px;color:var(--text-2,#5f6368);line-height:1.5;margin:0}
.me-sec-tit{display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap;margin:0 0 12px}
.me-sec-tit h3{margin:0;font-family:var(--serif,Georgia,serif);font-size:18px;font-weight:500;color:var(--text,#202124)}
.me-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(240px,1fr));gap:12px}
.me-card{border:1px solid var(--line,#dadce0);border-radius:12px;padding:14px 16px;background:var(--surface,#fff);display:flex;flex-direction:column;gap:6px}
.me-card-ciudad{font-family:var(--serif,Georgia,serif);font-size:17px;color:var(--text,#202124)}
.me-card-sub{font-size:12px;color:var(--text-2,#5f6368);line-height:1.4}
.me-card-acc{display:flex;gap:8px;flex-wrap:wrap;margin-top:6px}
.me-btn{display:inline-flex;align-items:center;gap:6px;border:1px solid var(--line,#dadce0);background:var(--surface,#fff);color:var(--primary-ink,#1967d2);border-radius:18px;padding:5px 12px;font-size:12.5px;font-weight:500;cursor:pointer;font-family:inherit}
.me-btn:hover{background:var(--hover,#f1f3f4)}
.me-btn.prim{background:var(--primary,#1a73e8);border-color:var(--primary,#1a73e8);color:var(--on-primary,#fff)}
.me-btn.prim:hover{background:var(--primary-hover,#1765cc)}
.me-btn.suave{color:var(--text-2,#5f6368)}
.me-btn:disabled{opacity:.5;cursor:default}
.me-sel{font-family:inherit;font-size:12.5px;color:var(--text,#202124);background:var(--surface,#fff);border:1px solid var(--line,#dadce0);border-radius:18px;padding:5px 10px;max-width:190px;cursor:pointer}
.me-ico{border:none;background:none;color:var(--text-2,#5f6368);cursor:pointer;padding:5px 7px;border-radius:50%;font-size:13px;line-height:1}
.me-ico:hover{background:var(--hover,#f1f3f4);color:var(--text,#202124)}
.me-ico.on{color:var(--primary,#1a73e8)}
.me-ico.del:hover{color:var(--bad,#c5221f)}
.me-vacio{border:1px dashed var(--line,#dadce0);border-radius:12px;padding:22px;text-align:center;color:var(--text-2,#5f6368);font-size:13.5px}
.me-herr{display:flex;gap:10px;align-items:center;flex-wrap:wrap}
.me-herr input[type=search]{font-family:inherit;font-size:13px;color:var(--text,#202124);background:var(--surface,#fff);border:1px solid var(--line,#dadce0);border-radius:18px;padding:6px 12px;min-width:200px}
.me-herr label{font-size:13px;color:var(--text-2,#5f6368);display:inline-flex;gap:6px;align-items:center;cursor:pointer}
.me-lista{border:1px solid var(--line,#dadce0);border-radius:12px;overflow:hidden}
.me-fila{display:grid;grid-template-columns:minmax(190px,1.6fr) minmax(110px,.7fr) minmax(150px,1.1fr) auto;gap:10px;align-items:center;padding:10px 14px;border-top:1px solid var(--line,#dadce0);font-size:13.5px}
.me-fila:first-child{border-top:none}
.me-fila:hover{background:var(--hover,#f1f3f4)}
.me-f-ciudad{font-weight:600;color:var(--text,#202124)}
.me-f-muni{display:block;font-weight:400;font-size:12px;color:var(--text-2,#5f6368);margin-top:1px}
.me-f-dpto{color:var(--text-2,#5f6368);font-size:12.5px}
.me-f-acc{display:flex;gap:6px;justify-content:flex-end;flex-wrap:wrap}
.me-chip{display:inline-block;padding:2px 9px;border-radius:999px;font-size:11.5px;font-weight:600;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;max-width:100%}
.me-chip.libre{background:var(--hover,#f1f3f4);color:var(--text-2,#5f6368)}
.me-chip.mia{background:var(--primary-soft,#e8f0fe);color:var(--primary-ink,#1967d2)}
.me-chip.otro{background:transparent;color:var(--text-2,#5f6368);border:1px solid var(--line,#dadce0)}
.me-cargando{padding:40px;text-align:center;color:var(--text-2,#5f6368)}
/* Notas */
.me-notas{columns:3 260px;column-gap:12px}
.me-nota{break-inside:avoid;margin:0 0 12px;border:1px solid var(--line,#dadce0);border-radius:12px;padding:12px 14px 8px;background:var(--surface,#fff);display:flex;flex-direction:column;gap:6px}
.me-nota.fijada{border-color:var(--primary,#1a73e8);box-shadow:inset 3px 0 0 var(--primary,#1a73e8)}
.me-nota-top{display:flex;align-items:flex-start;gap:6px}
.me-nota-tit{flex:1;font-weight:600;font-size:14.5px;color:var(--text,#202124);word-break:break-word}
.me-nota-txt{font-size:13.5px;line-height:1.5;color:var(--text,#202124);white-space:pre-wrap;word-break:break-word;margin:0}
.me-check{display:flex;gap:8px;align-items:flex-start;font-size:13.5px;line-height:1.45;padding:2px 0;cursor:pointer;color:var(--text,#202124)}
.me-check input{margin-top:3px;accent-color:var(--primary,#1a73e8);cursor:pointer}
.me-check.hecho span{text-decoration:line-through;color:var(--text-2,#5f6368)}
.me-nota-pie{display:flex;justify-content:space-between;align-items:center;gap:6px;font-size:11.5px;color:var(--text-3,#80868b);border-top:1px solid var(--line,#dadce0);padding-top:6px;margin-top:2px}
.me-progreso{font-size:11.5px;color:var(--text-2,#5f6368)}
.me-editor{border:1px solid var(--primary,#1a73e8);border-radius:12px;padding:14px;background:var(--surface,#fff);display:flex;flex-direction:column;gap:10px}
.me-editor input[type=text],.me-editor textarea{font-family:inherit;font-size:14px;color:var(--text,#202124);background:var(--surface,#fff);border:1px solid var(--line,#dadce0);border-radius:8px;padding:8px 10px;box-sizing:border-box;width:100%}
.me-editor .me-ed-tit{font-weight:600;font-size:15px}
.me-editor textarea{min-height:140px;resize:vertical;line-height:1.5}
.me-ed-item{display:flex;gap:8px;align-items:center}
.me-ed-item input[type=checkbox]{accent-color:var(--primary,#1a73e8)}
.me-ed-item input[type=text]{padding:6px 9px;font-size:13.5px}
.me-ed-pie{display:flex;justify-content:space-between;gap:8px;flex-wrap:wrap;align-items:center}
.me-ed-ayuda{font-size:12px;color:var(--text-2,#5f6368)}
/* Agenda */
.me-ag{display:grid;grid-template-columns:minmax(0,1fr) 330px;gap:18px;align-items:start}
.me-cal-head{display:flex;align-items:center;justify-content:space-between;gap:10px;margin-bottom:10px;flex-wrap:wrap}
.me-cal-mes{font-family:var(--serif,Georgia,serif);font-size:20px;font-weight:500;color:var(--text,#202124)}
.me-cal-nav{display:flex;gap:6px;align-items:center}
.me-cal{display:grid;grid-template-columns:repeat(7,minmax(0,1fr));border:1px solid var(--line,#dadce0);border-radius:12px;overflow:hidden;background:var(--surface,#fff)}
.me-cal-dsem{font-size:11.5px;font-weight:600;color:var(--text-2,#5f6368);text-align:center;padding:8px 0;border-bottom:1px solid var(--line,#dadce0);text-transform:uppercase;letter-spacing:.04em}
.me-cal-dia{min-height:92px;padding:5px 6px;border-right:1px solid var(--line,#dadce0);border-bottom:1px solid var(--line,#dadce0);cursor:pointer;display:flex;flex-direction:column;gap:2px;min-width:0;background:none;text-align:left;font-family:inherit;color:inherit}
.me-cal-dia:nth-child(7n){border-right:none}
.me-cal-dia:hover{background:var(--hover,#f1f3f4)}
.me-cal-dia.fuera{opacity:.45}
.me-cal-dia.sel{background:var(--primary-soft,#e8f0fe);box-shadow:inset 0 0 0 2px var(--primary,#1a73e8)}
.me-cal-num{font-size:12.5px;font-weight:600;width:24px;height:24px;display:inline-flex;align-items:center;justify-content:center;border-radius:50%;color:var(--text,#202124)}
.me-cal-dia.hoy .me-cal-num{background:var(--primary,#1a73e8);color:var(--on-primary,#fff)}
.me-cal-ev{font-size:11.5px;line-height:1.3;padding:1px 5px;border-radius:4px;background:var(--primary-soft,#e8f0fe);color:var(--primary-ink,#1967d2);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.me-cal-ev.hecho{background:var(--hover,#f1f3f4);color:var(--text-3,#80868b);text-decoration:line-through}
.me-cal-ev.vencido{background:transparent;color:var(--bad,#c5221f);box-shadow:inset 0 0 0 1px var(--bad,#c5221f)}
.me-cal-mas{font-size:11px;color:var(--text-2,#5f6368);padding-left:3px}
.me-panel{border:1px solid var(--line,#dadce0);border-radius:12px;padding:14px 16px;background:var(--surface,#fff);display:flex;flex-direction:column;gap:12px}
.me-panel-tit{display:flex;justify-content:space-between;align-items:center;gap:8px}
.me-panel-tit h4{margin:0;font-family:var(--serif,Georgia,serif);font-size:17px;font-weight:500;color:var(--text,#202124)}
.me-ev{display:flex;gap:10px;align-items:flex-start;padding:8px 0;border-top:1px solid var(--line,#dadce0)}
.me-ev:first-child{border-top:none}
.me-ev input[type=checkbox]{margin-top:3px;accent-color:var(--primary,#1a73e8);cursor:pointer}
.me-ev-cuerpo{flex:1;min-width:0}
.me-ev-tit{font-size:14px;font-weight:600;color:var(--text,#202124);word-break:break-word}
.me-ev.hecho .me-ev-tit{text-decoration:line-through;color:var(--text-2,#5f6368)}
.me-ev-meta{font-size:12.5px;color:var(--text-2,#5f6368);margin-top:2px;display:flex;flex-direction:column;gap:2px;word-break:break-word}
.me-ev-meta a{color:var(--primary-ink,#1967d2)}
.me-ev-notas{font-size:12.5px;color:var(--text,#202124);white-space:pre-wrap;margin-top:4px;word-break:break-word}
.me-ev-acc{display:flex;gap:2px}
.me-ev-pend{font-size:11px;font-weight:600;color:var(--bad,#c5221f)}
.me-ag-form{display:flex;flex-direction:column;gap:8px}
.me-ag-form label{font-size:12px;color:var(--text-2,#5f6368);display:flex;flex-direction:column;gap:3px}
.me-ag-form input,.me-ag-form textarea{font-family:inherit;font-size:13.5px;color:var(--text,#202124);background:var(--surface,#fff);border:1px solid var(--line,#dadce0);border-radius:8px;padding:7px 9px;box-sizing:border-box;width:100%}
.me-ag-form textarea{min-height:70px;resize:vertical}
.me-ag-dos{display:grid;grid-template-columns:1fr 1fr;gap:8px}
.me-prox{display:flex;gap:10px;font-size:13px;padding:5px 0;cursor:pointer;border-radius:6px}
.me-prox:hover{background:var(--hover,#f1f3f4)}
.me-prox-f{flex:0 0 74px;color:var(--text-2,#5f6368);font-size:12px;padding-top:1px}
.me-prox-t{flex:1;min-width:0;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;color:var(--text,#202124)}
.me-sub-tit{font-size:12px;font-weight:600;color:var(--text-2,#5f6368);text-transform:uppercase;letter-spacing:.05em;margin:0}
.nav-item .me-aviso-hoy{margin-left:auto;background:var(--primary,#1a73e8);color:var(--on-primary,#fff);font-size:11px;font-weight:700;min-width:18px;height:18px;padding:0 5px;border-radius:9px;display:inline-flex;align-items:center;justify-content:center;box-sizing:border-box}
.nav-item .me-aviso-hoy[hidden]{display:none}
@media (max-width:1000px){.me-ag{grid-template-columns:1fr}}
@media (max-width:700px){
  .me-cal-dia{min-height:58px;padding:3px}
  .me-cal-ev{font-size:0;height:6px;padding:0;border-radius:3px}
  .me-cal-mas{font-size:10px}
}
@media (max-width:700px){
  .me-wrap{padding:14px}.me-tabs{padding:6px 10px 0}
  .me-fila{grid-template-columns:1fr auto;grid-template-areas:"c a" "d a" "e a"}
  .me-f-ciudad{grid-area:c}.me-f-dpto{grid-area:d}.me-f-estado{grid-area:e}.me-f-acc{grid-area:a}
}
`;
    const s = document.createElement('style');
    s.id = 'meEstilos';
    s.textContent = css;
    document.head.appendChild(s);
  }

  const cont = () => document.getElementById('miEspacioBody');

  // ───────────── Carga general ─────────────
  async function cargar() {
    inyectarEstilos();
    const el = cont();
    if (!el) return;
    if (!st.usuario) el.innerHTML = '<div class="me-cargando"><i class="fa-solid fa-spinner fa-spin"></i> Cargando…</div>';
    try {
      const { data: { user } } = await sb.auth.getUser();
      st.usuario = user;
      const { data: perfil } = await sb.from('perfiles').select('rol').eq('id', user?.id).maybeSingle();
      st.rol = perfil?.rol || null;
      await cargarTab(st.tab);
      render();
    } catch (err) {
      el.innerHTML = `<div class="me-vacio">No se pudo cargar Mi espacio.<br><small>${esc(err.message || err)}</small></div>`;
    }
  }

  async function cambiarTab(tab) {
    if (tab === st.tab) return;
    if ((st.edit || st.agEdit) && !confirm('Hay cambios sin guardar. ¿Salir sin guardar?')) return;
    st.edit = null;
    st.agEdit = null;
    st.tab = tab;
    try { sessionStorage.setItem('dfpm-miespacio-tab', tab); } catch (e) {}
    render();
    try { await cargarTab(tab); } catch (err) { alert('No se pudo cargar: ' + (err.message || err)); }
    render();
  }

  function cargarTab(tab) {
    if (tab === 'notas')  return cargarNotas();
    if (tab === 'agenda') return cargarAgenda();
    return cargarCiudades();
  }

  function render() {
    const el = cont();
    if (!el) return;
    const tabs = `
      <div class="me-tabs" role="tablist">
        <button class="me-tab ${st.tab === 'ciudades' ? 'activa' : ''}" data-acc="tab" data-id="ciudades" role="tab"><i class="fa-solid fa-city"></i> Mis ciudades</button>
        <button class="me-tab ${st.tab === 'notas' ? 'activa' : ''}" data-acc="tab" data-id="notas" role="tab"><i class="fa-solid fa-note-sticky"></i> Notas</button>
        <button class="me-tab ${st.tab === 'agenda' ? 'activa' : ''}" data-acc="tab" data-id="agenda" role="tab"><i class="fa-solid fa-calendar-days"></i> Agenda</button>
      </div>`;
    if (st.tab === 'notas')       { el.innerHTML = tabs + htmlNotas();    enlazarNotas(); }
    else if (st.tab === 'agenda') { el.innerHTML = tabs + htmlAgenda();   enlazarAgenda(); }
    else                          { el.innerHTML = tabs + htmlCiudades(); enlazarCiudades(); }
  }

  // ───────────── Ciudades ─────────────
  async function cargarCiudades() {
    const { data, error } = await sb.from('ciudades')
      .select('id, ciudad, municipalidad, dpto, responsable_id').eq('activo', true).order('ciudad');
    if (error) throw error;
    st.ciudades = data || [];
    const ids = [...new Set(st.ciudades.map(c => c.responsable_id).filter(Boolean))];
    st.nombres = {};
    if (ids.length) {
      const { data: perfiles } = await sb.from('perfiles').select('id, nombre').in('id', ids);
      (perfiles || []).forEach(p => { st.nombres[p.id] = p.nombre; });
    }
    if (st.rol === 'admin') {
      const { data: us } = await sb.from('perfiles').select('id, nombre, rol, direccion')
        .eq('activo', true).in('rol', ['admin', 'director', 'coordinador', 'tecnico']).order('nombre');
      st.usuariosAsignables = (us || []).filter(u => u.rol === 'admin' || u.direccion === 'DFPM');
    }
  }

  function htmlCiudades() {
    if (!st.ciudades.length) return '<div class="me-cargando"><i class="fa-solid fa-spinner fa-spin"></i> Cargando…</div>';
    const yo = st.usuario?.id;
    const esAdmin = st.rol === 'admin';
    const mias = st.ciudades.filter(c => c.responsable_id === yo);
    const libres = st.ciudades.filter(c => !c.responsable_id).length;

    const tarjetas = mias.length
      ? `<div class="me-grid">${mias.map(c => `
          <div class="me-card">
            <div class="me-card-ciudad">${esc(c.ciudad)}</div>
            <div class="me-card-sub">${esc(c.municipalidad)}<br>${esc(c.dpto)}</div>
            <div class="me-card-acc">
              <button class="me-btn prim" data-acc="ayuda" data-id="${c.id}"><i class="fa-solid fa-file-lines"></i> Ayuda memoria</button>
              <button class="me-btn suave" data-acc="soltar" data-id="${c.id}" title="Dejar de ser responsable"><i class="fa-solid fa-arrow-right-from-bracket"></i> Soltar</button>
            </div>
          </div>`).join('')}</div>`
      : `<div class="me-vacio">Aún no tienes ciudades a cargo. Elígelas en la lista de abajo.</div>`;

    const q = norm(st.filtro);
    const visibles = st.ciudades.filter(c =>
      (!st.soloLibres || !c.responsable_id) &&
      (!q || norm(c.ciudad + ' ' + c.dpto + ' ' + c.municipalidad).includes(q)));

    const filas = visibles.map(c => {
      let estado, acc = '';
      if (esAdmin) {
        // El admin asigna, reasigna o libera cualquier ciudad desde la lista
        const opts = ['<option value="">— Libre —</option>'].concat(st.usuariosAsignables.map(u =>
          `<option value="${u.id}" ${u.id === c.responsable_id ? 'selected' : ''}>${esc(u.nombre)}</option>`));
        estado = !c.responsable_id ? '<span class="me-chip libre">Libre</span>'
               : c.responsable_id === yo ? '<span class="me-chip mia">Tuya</span>'
               : `<span class="me-chip otro" title="${esc(st.nombres[c.responsable_id] || '')}">${esc(st.nombres[c.responsable_id] || 'Sin nombre')}</span>`;
        acc = `<select class="me-sel" data-reasignar="${c.id}" aria-label="Responsable de ${esc(c.ciudad)}">${opts.join('')}</select>` +
              (c.responsable_id && c.responsable_id !== yo
                ? `<button class="me-btn suave" data-acc="ayuda" data-id="${c.id}" title="Ver ayuda memoria"><i class="fa-solid fa-file-lines"></i></button>` : '');
      } else if (!c.responsable_id) {
        estado = '<span class="me-chip libre">Libre</span>';
        acc = `<button class="me-btn" data-acc="tomar" data-id="${c.id}"><i class="fa-solid fa-plus"></i> Elegir</button>`;
      } else if (c.responsable_id === yo) {
        estado = '<span class="me-chip mia">Tuya</span>';
      } else {
        const n = st.nombres[c.responsable_id] || 'otra persona';
        estado = `<span class="me-chip otro" title="Asignada a ${esc(n)}">Asignada a ${esc(n)}</span>`;
      }
      return `<div class="me-fila">
          <span class="me-f-ciudad">${esc(c.ciudad)}<span class="me-f-muni">${esc(c.municipalidad)}</span></span>
          <span class="me-f-dpto">${esc(c.dpto)}</span>
          <span class="me-f-estado">${estado}</span>
          <span class="me-f-acc">${acc}</span>
        </div>`;
    }).join('');

    return `
      <div class="me-wrap">
        <p class="me-intro">Aquí eliges las ciudades que tienes a cargo y llevas su ayuda memoria.
          La ayuda memoria es de la ciudad: si un día la ciudad pasa a otra persona, la recibe con todo lo avanzado.</p>
        <section>
          <div class="me-sec-tit"><h3>Mis ciudades</h3><span class="count-badge">${mias.length}</span></div>
          ${tarjetas}
        </section>
        <section>
          <div class="me-sec-tit">
            <h3>Todas las ciudades</h3>
            <div class="me-herr">
              <input type="search" id="meBuscar" placeholder="Buscar ciudad o departamento" value="${esc(st.filtro)}" aria-label="Buscar ciudad"/>
              <label><input type="checkbox" id="meSoloLibres" ${st.soloLibres ? 'checked' : ''}/> Solo libres (${libres})</label>
            </div>
          </div>
          ${visibles.length ? `<div class="me-lista">${filas}</div>` : '<div class="me-vacio">Ninguna ciudad coincide con la búsqueda.</div>'}
        </section>
        ${esAdmin ? htmlAdminCiudades() : ''}
      </div>`;
  }

  // Solo admin: agregar una ciudad nueva a la lista oficial
  function htmlAdminCiudades() {
    return `
      <section>
        <div class="me-sec-tit"><h3>Agregar ciudad nueva</h3></div>
        <div class="me-panel">
          <p class="me-intro">Aparecerá en la lista de todos como <b>Libre</b>. Para asignarla, usa el selector de la lista de arriba.</p>
          <div class="me-ag-form">
            <div class="me-ag-dos">
              <label>Ciudad *<input type="text" id="nuevaCiudad" maxlength="80" placeholder="Ej.: Jaén"/></label>
              <label>Departamento *<input type="text" id="nuevaDpto" maxlength="80" placeholder="Ej.: Cajamarca"/></label>
            </div>
            <label>Municipalidad *<input type="text" id="nuevaMuni" maxlength="150" placeholder="Ej.: Municipalidad Provincial de Jaén"/></label>
            <div class="me-ed-pie"><span></span>
              <button class="me-btn prim" data-acc="ciudad-agregar"><i class="fa-solid fa-plus"></i> Agregar ciudad</button>
            </div>
          </div>
        </div>
      </section>`;
  }

  async function reasignarCiudad(ciudadId, usuarioId) {
    const c = st.ciudades.find(x => x.id === ciudadId);
    if (!c) return;
    const destino = usuarioId ? (st.usuariosAsignables.find(u => u.id === usuarioId)?.nombre || 'esa persona') : null;
    const actual = c.responsable_id ? (st.nombres[c.responsable_id] || 'su responsable actual') : null;
    const msg = destino
      ? `¿Asignar ${c.ciudad} a ${destino}?${actual ? `\n\nDejará de ser de ${actual}. La ayuda memoria pasa con la ciudad.` : ''}`
      : `¿Dejar ${c.ciudad} libre?\n\nSu ayuda memoria se conserva para quien la tome después.`;
    if (!confirm(msg)) { render(); return; }
    await conBloqueo(async () => {
      const { error } = await sb.rpc('asignar_ciudad', { p_ciudad_id: ciudadId, p_usuario: usuarioId || null });
      if (error) alert(error.message || 'No se pudo reasignar.');
      await cargarCiudades();
    });
    render();
  }

  async function agregarCiudad() {
    const val = id => (document.getElementById(id)?.value || '').trim().replace(/\s+/g, ' ');
    const ciudad = val('nuevaCiudad'), dpto = val('nuevaDpto'), municipalidad = val('nuevaMuni');
    if (!ciudad || !dpto || !municipalidad) { alert('Completa ciudad, departamento y municipalidad.'); return; }
    if (st.ciudades.some(c => norm(c.ciudad) === norm(ciudad))) { alert(`Ya existe una ciudad llamada "${ciudad}".`); return; }
    await conBloqueo(async () => {
      const { error } = await sb.from('ciudades').insert({ ciudad, dpto, municipalidad });
      if (error) { alert('No se pudo agregar: ' + error.message); return; }
      await cargarCiudades();
    });
    render();
  }

  function enlazarCiudades() {
    const buscar = document.getElementById('meBuscar');
    if (!buscar) return;
    buscar.addEventListener('input', () => {
      st.filtro = buscar.value;
      const pos = buscar.selectionStart;
      render();
      const b = document.getElementById('meBuscar');
      b.focus(); b.setSelectionRange(pos, pos);
    });
    document.getElementById('meSoloLibres').addEventListener('change', e => { st.soloLibres = e.target.checked; render(); });
    document.querySelectorAll('#miEspacioBody select[data-reasignar]').forEach(sel => {
      sel.addEventListener('change', () => reasignarCiudad(Number(sel.dataset.reasignar), sel.value));
    });
  }

  async function accionCiudad(tipo, id) {
    const c = st.ciudades.find(x => x.id === id);
    if (!c) return;
    if (tipo === 'ayuda') { AyudaMemoria.abrirCiudad(id); return; }
    if (tipo === 'soltar' && !confirm(`¿Soltar ${c.ciudad}?\n\nDejarás de ser su responsable. Su ayuda memoria se conserva y la verá quien la elija después.`)) return;
    await conBloqueo(async () => {
      const { error } = tipo === 'tomar'
        ? await sb.rpc('tomar_ciudad', { p_ciudad_id: id })
        : await sb.rpc('soltar_ciudad', { p_ciudad_id: id });
      if (error) alert(error.message || 'No se pudo completar la acción.');
      await cargarCiudades();
    });
    render();
  }

  // ───────────── Notas ─────────────
  async function cargarNotas() {
    const { data, error } = await sb.from('notas')
      .select('id, tipo, titulo, contenido, items, fijada, updated_at')
      .order('fijada', { ascending: false }).order('updated_at', { ascending: false });
    if (error) throw error;
    st.notas = data || [];
    st.notasCargadas = true;
  }

  function htmlNotaVista(n) {
    let cuerpo = '';
    if (n.tipo === 'lista') {
      const items = Array.isArray(n.items) ? n.items : [];
      const hechos = items.filter(i => i.hecho).length;
      cuerpo = items.map((it, i) => `
        <label class="me-check ${it.hecho ? 'hecho' : ''}">
          <input type="checkbox" data-nota="${n.id}" data-item="${i}" ${it.hecho ? 'checked' : ''}/>
          <span>${esc(it.texto)}</span>
        </label>`).join('') +
        (items.length ? `<div class="me-progreso">${hechos} de ${items.length} hechos</div>` : '');
    } else {
      cuerpo = n.contenido ? `<p class="me-nota-txt">${esc(n.contenido)}</p>` : '';
    }
    return `
      <div class="me-nota ${n.fijada ? 'fijada' : ''}">
        <div class="me-nota-top">
          <div class="me-nota-tit">${esc(n.titulo || (n.tipo === 'lista' ? 'Pendientes' : 'Nota'))}</div>
          <button class="me-ico ${n.fijada ? 'on' : ''}" data-acc="fijar" data-id="${n.id}" title="${n.fijada ? 'Desfijar' : 'Fijar arriba'}"><i class="fa-solid fa-thumbtack"></i></button>
        </div>
        ${cuerpo}
        <div class="me-nota-pie">
          <span>${esc(fmtFecha(n.updated_at))}</span>
          <span>
            <button class="me-ico" data-acc="editar" data-id="${n.id}" title="Editar"><i class="fa-solid fa-pen"></i></button>
            <button class="me-ico del" data-acc="borrar" data-id="${n.id}" title="Borrar"><i class="fa-solid fa-trash"></i></button>
          </span>
        </div>
      </div>`;
  }

  function htmlEditor() {
    const e = st.edit;
    const cuerpo = e.tipo === 'lista'
      ? `<div id="meItems">${e.items.map((it, i) => `
          <div class="me-ed-item">
            <input type="checkbox" data-ed-hecho="${i}" ${it.hecho ? 'checked' : ''} title="Hecho"/>
            <input type="text" data-ed-item="${i}" value="${esc(it.texto)}" placeholder="Pendiente…"/>
            <button class="me-ico del" data-acc="ed-quitar" data-id="${i}" title="Quitar"><i class="fa-solid fa-xmark"></i></button>
          </div>`).join('')}</div>
        <div><button class="me-btn suave" data-acc="ed-agregar"><i class="fa-solid fa-plus"></i> Agregar pendiente</button>
          <span class="me-ed-ayuda">· Enter agrega otro</span></div>`
      : `<textarea id="meEdTexto" placeholder="Escribe tu nota…">${esc(e.contenido)}</textarea>`;
    return `
      <div class="me-editor">
        <input type="text" class="me-ed-tit" id="meEdTitulo" value="${esc(e.titulo)}" placeholder="${e.tipo === 'lista' ? 'Título (ej.: Pendientes de la semana)' : 'Título'}" maxlength="120"/>
        ${cuerpo}
        <div class="me-ed-pie">
          <span class="me-ed-ayuda"><i class="fa-solid fa-lock"></i> Solo tú ves tus notas.</span>
          <span style="display:flex;gap:8px">
            <button class="me-btn" data-acc="ed-cancelar">Cancelar</button>
            <button class="me-btn prim" data-acc="ed-guardar"><i class="fa-solid fa-floppy-disk"></i> Guardar</button>
          </span>
        </div>
      </div>`;
  }

  function htmlNotas() {
    if (!st.notasCargadas) return '<div class="me-cargando"><i class="fa-solid fa-spinner fa-spin"></i> Cargando…</div>';
    const visibles = st.notas.filter(n => !st.edit || n.id !== st.edit.id);
    return `
      <div class="me-wrap">
        <section>
          <div class="me-sec-tit">
            <h3>Mis notas</h3>
            <div class="me-herr">
              <button class="me-btn" data-acc="nueva" data-id="texto" ${st.edit ? 'disabled' : ''}><i class="fa-solid fa-align-left"></i> Nota de texto</button>
              <button class="me-btn" data-acc="nueva" data-id="lista" ${st.edit ? 'disabled' : ''}><i class="fa-solid fa-list-check"></i> Lista de pendientes</button>
            </div>
          </div>
          <p class="me-intro" style="margin-bottom:14px"><i class="fa-solid fa-lock"></i> Tu bloc personal: temas pendientes, apuntes o listas para marcar. Nadie más las ve, ni el administrador.</p>
          ${st.edit ? htmlEditor() : ''}
          ${visibles.length
            ? `<div class="me-notas" style="${st.edit ? 'margin-top:16px' : ''}">${visibles.map(htmlNotaVista).join('')}</div>`
            : (st.edit ? '' : '<div class="me-vacio">Aún no tienes notas. Crea una nota de texto o una lista de pendientes.</div>')}
        </section>
      </div>`;
  }

  function enlazarNotas() {
    // Marcar / desmarcar desde la vista (se guarda al instante)
    document.querySelectorAll('#miEspacioBody input[data-nota]').forEach(chk => {
      chk.addEventListener('change', () => marcarItem(Number(chk.dataset.nota), Number(chk.dataset.item), chk.checked));
    });
    if (!st.edit) return;
    // Enter en un pendiente agrega otro debajo
    document.querySelectorAll('#miEspacioBody input[data-ed-item]').forEach(inp => {
      inp.addEventListener('keydown', ev => {
        if (ev.key !== 'Enter') return;
        ev.preventDefault();
        const i = Number(inp.dataset.edItem);
        leerEditor();
        st.edit.items.splice(i + 1, 0, { texto: '', hecho: false });
        render();
        document.querySelector(`#miEspacioBody input[data-ed-item="${i + 1}"]`)?.focus();
      });
    });
  }

  function leerEditor() {
    if (!st.edit) return;
    const t = document.getElementById('meEdTitulo');
    if (t) st.edit.titulo = t.value;
    const tx = document.getElementById('meEdTexto');
    if (tx) st.edit.contenido = tx.value;
    document.querySelectorAll('#miEspacioBody input[data-ed-item]').forEach(inp => {
      const i = Number(inp.dataset.edItem);
      if (st.edit.items[i]) st.edit.items[i].texto = inp.value;
    });
    document.querySelectorAll('#miEspacioBody input[data-ed-hecho]').forEach(chk => {
      const i = Number(chk.dataset.edHecho);
      if (st.edit.items[i]) st.edit.items[i].hecho = chk.checked;
    });
  }

  function nuevaNota(tipo) {
    st.edit = { id: null, tipo, titulo: '', contenido: '', items: tipo === 'lista' ? [{ texto: '', hecho: false }] : [] };
    render();
    document.getElementById('meEdTitulo')?.focus();
  }

  function editarNota(id) {
    const n = st.notas.find(x => x.id === id);
    if (!n) return;
    if (st.edit && !confirm('Hay una nota sin guardar. ¿Descartarla?')) return;
    st.edit = {
      id: n.id, tipo: n.tipo, titulo: n.titulo || '', contenido: n.contenido || '',
      items: (Array.isArray(n.items) ? n.items : []).map(i => ({ texto: i.texto || '', hecho: !!i.hecho })),
    };
    if (st.edit.tipo === 'lista' && !st.edit.items.length) st.edit.items.push({ texto: '', hecho: false });
    render();
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  async function guardarNota() {
    leerEditor();
    const e = st.edit;
    const items = e.items.map(i => ({ texto: i.texto.trim(), hecho: !!i.hecho })).filter(i => i.texto);
    const datos = {
      tipo: e.tipo,
      titulo: e.titulo.trim(),
      contenido: e.tipo === 'texto' ? e.contenido.replace(/\s+$/, '') : '',
      items: e.tipo === 'lista' ? items : [],
    };
    if (!datos.titulo && !datos.contenido.trim() && !datos.items.length) { alert('La nota está vacía.'); return; }
    await conBloqueo(async () => {
      const { error } = e.id
        ? await sb.from('notas').update(datos).eq('id', e.id)
        : await sb.from('notas').insert(datos);
      if (error) { alert('No se pudo guardar: ' + error.message); return; }
      st.edit = null;
      await cargarNotas();
    });
    render();
  }

  async function borrarNota(id) {
    const n = st.notas.find(x => x.id === id);
    if (!n || !confirm(`¿Borrar la nota "${n.titulo || 'sin título'}"? No se puede deshacer.`)) return;
    await conBloqueo(async () => {
      const { error } = await sb.from('notas').delete().eq('id', id);
      if (error) { alert('No se pudo borrar: ' + error.message); return; }
      await cargarNotas();
    });
    render();
  }

  async function fijarNota(id) {
    const n = st.notas.find(x => x.id === id);
    if (!n) return;
    await conBloqueo(async () => {
      const { error } = await sb.from('notas').update({ fijada: !n.fijada }).eq('id', id);
      if (error) { alert('No se pudo cambiar: ' + error.message); return; }
      await cargarNotas();
    });
    render();
  }

  async function marcarItem(id, i, hecho) {
    const n = st.notas.find(x => x.id === id);
    if (!n || !Array.isArray(n.items) || !n.items[i]) return;
    const items = n.items.map((it, k) => k === i ? { ...it, hecho } : it);
    n.items = items;          // se ve al instante
    if (!st.edit) render();
    const { error } = await sb.from('notas').update({ items }).eq('id', id);
    if (error) { alert('No se pudo guardar el cambio: ' + error.message); await cargarNotas(); render(); }
  }

  // ───────────── Agenda ─────────────
  // Rango visible: 6 semanas, de lunes a domingo, que cubren el mes
  function rangoCalendario() {
    const ini = new Date(st.agMes);
    ini.setDate(1 - ((ini.getDay() + 6) % 7));   // lunes anterior (o el mismo día 1)
    const fin = new Date(ini);
    fin.setDate(ini.getDate() + 41);
    return { ini, fin };
  }

  async function cargarAgenda() {
    if (!st.agMes) { const h = new Date(); st.agMes = new Date(h.getFullYear(), h.getMonth(), 1); }
    if (!st.agDia) st.agDia = hoyISO();
    const { ini, fin } = rangoCalendario();
    const manana = new Date(); manana.setDate(manana.getDate() + 1);
    const [resMes, resProx] = await Promise.all([
      sb.from('agenda').select('*').gte('fecha', isoLocal(ini)).lte('fecha', isoLocal(fin))
        .order('fecha').order('hora', { ascending: true, nullsFirst: true }),
      sb.from('agenda').select('id, titulo, fecha, hora').gte('fecha', isoLocal(manana)).eq('hecho', false)
        .order('fecha').order('hora', { ascending: true, nullsFirst: true }).limit(6),
    ]);
    if (resMes.error) throw resMes.error;
    if (resProx.error) throw resProx.error;
    st.agEntradas = resMes.data || [];
    st.agProximos = resProx.data || [];
    st.agCargada = true;
    actualizarAviso();
  }

  const entradasDe = dia => st.agEntradas.filter(e => e.fecha === dia);

  function htmlAgenda() {
    if (!st.agCargada) return '<div class="me-cargando"><i class="fa-solid fa-spinner fa-spin"></i> Cargando…</div>';
    const hoy = hoyISO();
    const { ini } = rangoCalendario();
    const mes = st.agMes.getMonth();

    let celdas = DIAS_CORTOS.map(d => `<div class="me-cal-dsem">${d}</div>`).join('');
    for (let i = 0; i < 42; i++) {
      const d = new Date(ini); d.setDate(ini.getDate() + i);
      const iso = isoLocal(d);
      const evs = entradasDe(iso);
      const max = 3;
      const chips = evs.slice(0, max).map(e => {
        const cls = e.hecho ? 'hecho' : (iso < hoy ? 'vencido' : '');
        return `<span class="me-cal-ev ${cls}" title="${esc((fmtHora(e.hora) ? fmtHora(e.hora) + ' ' : '') + e.titulo)}">${e.hora ? esc(fmtHora(e.hora)) + ' ' : ''}${esc(e.titulo)}</span>`;
      }).join('');
      const clases = ['me-cal-dia', d.getMonth() !== mes ? 'fuera' : '', iso === hoy ? 'hoy' : '', iso === st.agDia ? 'sel' : ''].join(' ');
      celdas += `<button type="button" class="${clases}" data-acc="ag-dia" data-id="${iso}" aria-label="${esc(fmtDiaLargo(iso))}${evs.length ? ', ' + evs.length + ' entradas' : ''}">
          <span class="me-cal-num">${d.getDate()}</span>${chips}${evs.length > max ? `<span class="me-cal-mas">+${evs.length - max} más</span>` : ''}
        </button>`;
    }

    return `
      <div class="me-wrap">
        <p class="me-intro"><i class="fa-solid fa-lock"></i> Tu agenda personal: reuniones, Meet, recordatorios o cualquier mensaje. Solo tú la ves.</p>
        <div class="me-ag">
          <div>
            <div class="me-cal-head">
              <span class="me-cal-mes">${MESES[mes].charAt(0).toUpperCase() + MESES[mes].slice(1)} ${st.agMes.getFullYear()}</span>
              <span class="me-cal-nav">
                <button class="me-btn suave" data-acc="ag-hoy">Hoy</button>
                <button class="me-ico" data-acc="ag-mes" data-id="-1" title="Mes anterior" aria-label="Mes anterior"><i class="fa-solid fa-chevron-left"></i></button>
                <button class="me-ico" data-acc="ag-mes" data-id="1" title="Mes siguiente" aria-label="Mes siguiente"><i class="fa-solid fa-chevron-right"></i></button>
              </span>
            </div>
            <div class="me-cal">${celdas}</div>
          </div>
          <div style="display:flex;flex-direction:column;gap:14px">
            ${htmlPanelDia()}
            ${htmlProximos()}
          </div>
        </div>
      </div>`;
  }

  function htmlPanelDia() {
    const dia = st.agDia;
    if (st.agEdit) {
      const e = st.agEdit;
      return `
        <div class="me-panel">
          <div class="me-panel-tit"><h4>${e.id ? 'Editar entrada' : 'Nueva entrada'}</h4></div>
          <div class="me-ag-form">
            <label>Título *<input type="text" id="agTitulo" value="${esc(e.titulo)}" maxlength="150" placeholder="Ej.: Reunión con la municipalidad"/></label>
            <div class="me-ag-dos">
              <label>Fecha *<input type="date" id="agFecha" value="${esc(e.fecha)}"/></label>
              <label>Hora<input type="time" id="agHora" value="${esc(fmtHora(e.hora))}"/></label>
            </div>
            <label>Lugar o enlace (Meet, Zoom…)<input type="text" id="agLugar" value="${esc(e.lugar)}" placeholder="Ej.: https://meet.google.com/… o Sala 3"/></label>
            <label>Mensaje o nota<textarea id="agNotas" placeholder="Lo que quieras recordar">${esc(e.notas)}</textarea></label>
            <div class="me-ed-pie">
              <span></span>
              <span style="display:flex;gap:8px">
                <button class="me-btn" data-acc="ag-cancelar">Cancelar</button>
                <button class="me-btn prim" data-acc="ag-guardar"><i class="fa-solid fa-floppy-disk"></i> Guardar</button>
              </span>
            </div>
          </div>
        </div>`;
    }
    const hoy = hoyISO();
    const evs = entradasDe(dia);
    const lista = evs.length ? evs.map(e => {
      const lugar = e.lugar
        ? (esEnlace(e.lugar)
            ? `<span><i class="fa-solid fa-link"></i> <a href="${esc(e.lugar.trim())}" target="_blank" rel="noopener noreferrer">${esc(e.lugar.trim().replace(/^https?:\/\//i, '').slice(0, 45))}</a></span>`
            : `<span><i class="fa-solid fa-location-dot"></i> ${esc(e.lugar)}</span>`)
        : '';
      return `
        <div class="me-ev ${e.hecho ? 'hecho' : ''}">
          <input type="checkbox" data-ag-hecho="${e.id}" ${e.hecho ? 'checked' : ''} title="Marcar como hecho"/>
          <div class="me-ev-cuerpo">
            <div class="me-ev-tit">${esc(e.titulo)}</div>
            <div class="me-ev-meta">
              <span><i class="fa-regular fa-clock"></i> ${e.hora ? esc(fmtHora(e.hora)) : 'Sin hora'}${!e.hecho && dia < hoy ? ' · <span class="me-ev-pend">Pendiente</span>' : ''}</span>
              ${lugar}
            </div>
            ${e.notas ? `<div class="me-ev-notas">${esc(e.notas)}</div>` : ''}
          </div>
          <div class="me-ev-acc">
            <button class="me-ico" data-acc="ag-editar" data-id="${e.id}" title="Editar"><i class="fa-solid fa-pen"></i></button>
            <button class="me-ico del" data-acc="ag-borrar" data-id="${e.id}" title="Borrar"><i class="fa-solid fa-trash"></i></button>
          </div>
        </div>`;
    }).join('') : '<div class="me-ed-ayuda">Nada para este día.</div>';
    return `
      <div class="me-panel">
        <div class="me-panel-tit">
          <h4>${dia === hoy ? 'Hoy · ' : ''}${esc(fmtDiaLargo(dia))}</h4>
          <button class="me-btn prim" data-acc="ag-nueva"><i class="fa-solid fa-plus"></i> Agregar</button>
        </div>
        <div>${lista}</div>
      </div>`;
  }

  function htmlProximos() {
    if (!st.agProximos.length) return '';
    return `
      <div class="me-panel">
        <p class="me-sub-tit">Próximos</p>
        <div>${st.agProximos.map(e => {
          const d = desdeISO(e.fecha);
          const f = d.toLocaleDateString('es-PE', { weekday: 'short', day: 'numeric', month: 'short' });
          return `<div class="me-prox" data-acc="ag-ir" data-id="${e.fecha}">
              <span class="me-prox-f">${esc(f)}</span>
              <span class="me-prox-t">${e.hora ? esc(fmtHora(e.hora)) + ' · ' : ''}${esc(e.titulo)}</span>
            </div>`;
        }).join('')}</div>
      </div>`;
  }

  function enlazarAgenda() {
    document.querySelectorAll('#miEspacioBody input[data-ag-hecho]').forEach(chk => {
      chk.addEventListener('change', () => marcarEntrada(Number(chk.dataset.agHecho), chk.checked));
    });
  }

  async function irAMes(delta) {
    st.agMes = new Date(st.agMes.getFullYear(), st.agMes.getMonth() + delta, 1);
    await recargarAgenda();
  }

  async function irADia(iso) {
    if (st.agEdit && !confirm('Hay una entrada sin guardar. ¿Descartarla?')) return;
    st.agEdit = null;
    st.agDia = iso;
    const d = desdeISO(iso);
    const cambiaMes = d.getMonth() !== st.agMes.getMonth() || d.getFullYear() !== st.agMes.getFullYear();
    if (cambiaMes) { st.agMes = new Date(d.getFullYear(), d.getMonth(), 1); await recargarAgenda(); }
    else render();
  }

  async function recargarAgenda() {
    try { await cargarAgenda(); } catch (err) { alert('No se pudo cargar la agenda: ' + (err.message || err)); }
    render();
  }

  function nuevaEntrada() {
    st.agEdit = { id: null, fecha: st.agDia, hora: '', titulo: '', lugar: '', notas: '' };
    render();
    document.getElementById('agTitulo')?.focus();
  }

  function editarEntrada(id) {
    const e = st.agEntradas.find(x => x.id === id);
    if (!e) return;
    st.agEdit = { id: e.id, fecha: e.fecha, hora: e.hora || '', titulo: e.titulo || '', lugar: e.lugar || '', notas: e.notas || '' };
    render();
    document.getElementById('agTitulo')?.focus();
  }

  async function guardarEntrada() {
    const val = id => (document.getElementById(id)?.value || '').trim();
    const datos = {
      titulo: val('agTitulo'),
      fecha:  val('agFecha'),
      hora:   val('agHora') || null,
      lugar:  val('agLugar') || null,
      notas:  (document.getElementById('agNotas')?.value || '').replace(/\s+$/, '') || null,
    };
    if (!datos.titulo) { alert('Escribe un título.'); document.getElementById('agTitulo')?.focus(); return; }
    if (!/^\d{4}-\d{2}-\d{2}$/.test(datos.fecha)) { alert('Elige una fecha.'); return; }
    const id = st.agEdit.id;
    await conBloqueo(async () => {
      const { error } = id
        ? await sb.from('agenda').update(datos).eq('id', id)
        : await sb.from('agenda').insert(datos);
      if (error) { alert('No se pudo guardar: ' + error.message); return; }
      st.agEdit = null;
      st.agDia = datos.fecha;
      st.agMes = new Date(desdeISO(datos.fecha).getFullYear(), desdeISO(datos.fecha).getMonth(), 1);
      await cargarAgenda();
    });
    render();
  }

  async function borrarEntrada(id) {
    const e = st.agEntradas.find(x => x.id === id);
    if (!e || !confirm(`¿Borrar "${e.titulo}"? No se puede deshacer.`)) return;
    await conBloqueo(async () => {
      const { error } = await sb.from('agenda').delete().eq('id', id);
      if (error) { alert('No se pudo borrar: ' + error.message); return; }
      await cargarAgenda();
    });
    render();
  }

  async function marcarEntrada(id, hecho) {
    const e = st.agEntradas.find(x => x.id === id);
    if (!e) return;
    e.hecho = hecho;       // se ve al instante
    render();
    const { error } = await sb.from('agenda').update({ hecho }).eq('id', id);
    if (error) alert('No se pudo guardar el cambio: ' + error.message);
    await recargarAgenda();
  }

  // Número junto a "Mi espacio" en el menú: entradas de hoy sin marcar como hechas
  async function actualizarAviso() {
    const el = document.getElementById('meAvisoHoy');
    if (!el || typeof sb === 'undefined') return;
    inyectarEstilos();
    try {
      const { count, error } = await sb.from('agenda')
        .select('id', { count: 'exact', head: true }).eq('fecha', hoyISO()).eq('hecho', false);
      if (error) throw error;
      el.textContent = count || '';
      el.hidden = !count;
      el.title = count ? `Hoy tienes ${count} ${count === 1 ? 'entrada' : 'entradas'} en tu agenda` : '';
    } catch (e) { el.hidden = true; }
  }

  // Al abrir la plataforma, calcular el aviso de hoy (sin bloquear nada)
  window.addEventListener('load', () => {
    setTimeout(async () => {
      try {
        const { data: { session } } = await sb.auth.getSession();
        if (session) actualizarAviso();
      } catch (e) { /* aviso opcional */ }
    }, 800);
  });

  // ───────────── Utilidades ─────────────
  async function conBloqueo(fn) {
    if (st.ocupado) return;
    st.ocupado = true;
    document.querySelectorAll('#miEspacioBody .me-btn, #miEspacioBody .me-ico').forEach(b => { b.disabled = true; });
    try { await fn(); } finally { st.ocupado = false; }
  }

  // Un solo listener para todos los botones de la vista
  document.addEventListener('click', e => {
    const b = e.target.closest('#miEspacioBody [data-acc]');
    if (!b || b.disabled || st.ocupado) return;
    const acc = b.dataset.acc, id = b.dataset.id;
    switch (acc) {
      case 'tab':         cambiarTab(id); break;
      case 'tomar':
      case 'soltar':
      case 'ayuda':       accionCiudad(acc, Number(id)); break;
      case 'nueva':       nuevaNota(id); break;
      case 'editar':      editarNota(Number(id)); break;
      case 'borrar':      borrarNota(Number(id)); break;
      case 'fijar':       fijarNota(Number(id)); break;
      case 'ed-guardar':  guardarNota(); break;
      case 'ed-cancelar': st.edit = null; render(); break;
      case 'ed-agregar':
        leerEditor(); st.edit.items.push({ texto: '', hecho: false }); render();
        document.querySelector(`#miEspacioBody input[data-ed-item="${st.edit.items.length - 1}"]`)?.focus();
        break;
      case 'ed-quitar':
        leerEditor(); st.edit.items.splice(Number(id), 1); render(); break;
      case 'ciudad-agregar': agregarCiudad(); break;
      // Agenda
      case 'ag-dia':      irADia(id); break;
      case 'ag-ir':       irADia(id); break;
      case 'ag-hoy':      irADia(hoyISO()); break;
      case 'ag-mes':
        if (st.agEdit && !confirm('Hay una entrada sin guardar. ¿Descartarla?')) break;
        st.agEdit = null; irAMes(Number(id)); break;
      case 'ag-nueva':    nuevaEntrada(); break;
      case 'ag-editar':   editarEntrada(Number(id)); break;
      case 'ag-borrar':   borrarEntrada(Number(id)); break;
      case 'ag-guardar':  guardarEntrada(); break;
      case 'ag-cancelar': st.agEdit = null; render(); break;
    }
  });

  window.MiEspacio = { cargar };
})();
