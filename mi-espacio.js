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

  const st = {
    tab: 'ciudades',
    usuario: null, rol: null,
    // ciudades
    ciudades: [], nombres: {}, filtro: '', soloLibres: false,
    // notas
    notas: [], notasCargadas: false, edit: null,   // edit = { id|null, tipo, titulo, contenido, items[] }
    ocupado: false,
  };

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
      if (st.tab === 'notas') await cargarNotas(); else await cargarCiudades();
      render();
    } catch (err) {
      el.innerHTML = `<div class="me-vacio">No se pudo cargar Mi espacio.<br><small>${esc(err.message || err)}</small></div>`;
    }
  }

  async function cambiarTab(tab) {
    if (tab === st.tab) return;
    if (st.edit && !confirm('Hay una nota sin guardar. ¿Salir sin guardar?')) return;
    st.edit = null;
    st.tab = tab;
    render();
    try {
      if (tab === 'notas') await cargarNotas(); else await cargarCiudades();
    } catch (err) { alert('No se pudo cargar: ' + (err.message || err)); }
    render();
  }

  function render() {
    const el = cont();
    if (!el) return;
    const tabs = `
      <div class="me-tabs" role="tablist">
        <button class="me-tab ${st.tab === 'ciudades' ? 'activa' : ''}" data-acc="tab" data-id="ciudades" role="tab"><i class="fa-solid fa-city"></i> Mis ciudades</button>
        <button class="me-tab ${st.tab === 'notas' ? 'activa' : ''}" data-acc="tab" data-id="notas" role="tab"><i class="fa-solid fa-note-sticky"></i> Notas</button>
      </div>`;
    el.innerHTML = tabs + (st.tab === 'notas' ? htmlNotas() : htmlCiudades());
    if (st.tab === 'notas') enlazarNotas(); else enlazarCiudades();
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
      if (!c.responsable_id) {
        estado = '<span class="me-chip libre">Libre</span>';
        acc = `<button class="me-btn" data-acc="tomar" data-id="${c.id}"><i class="fa-solid fa-plus"></i> Elegir</button>`;
      } else if (c.responsable_id === yo) {
        estado = '<span class="me-chip mia">Tuya</span>';
      } else {
        const n = st.nombres[c.responsable_id] || 'otra persona';
        estado = `<span class="me-chip otro" title="Asignada a ${esc(n)}">Asignada a ${esc(n)}</span>`;
      }
      if (esAdmin && c.responsable_id && c.responsable_id !== yo) {
        acc += `<button class="me-btn suave" data-acc="ayuda" data-id="${c.id}" title="Ver ayuda memoria"><i class="fa-solid fa-file-lines"></i></button>`;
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
      </div>`;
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
    }
  });

  window.MiEspacio = { cargar };
})();
