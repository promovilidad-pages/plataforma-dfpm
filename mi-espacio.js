/* =============================================
   PLATAFORMA DFPM — Mi espacio (Fase 2: Mis ciudades)
   2026-12-13. Vista personal para admin, director y técnico (el rol poi no entra a index.html).
   - Mis ciudades: las que tengo a cargo, con su ayuda memoria (es de la ciudad: pasa al
     siguiente responsable) y la opción de soltarlas.
   - Todas las ciudades: lista oficial; elegir las libres. Un solo responsable por ciudad.
   Tomar / soltar usa las funciones de Supabase tomar_ciudad / soltar_ciudad, que validan
   permisos en la base de datos (ver supabase/mi_espacio.sql).
   Usa la variable global `sb` (app.js) y AyudaMemoria.abrirCiudad (ayuda-memoria.js).
   Uso: MiEspacio.cargar()  (lo llama switchView('miespacio') en app.js)
   ============================================= */
(function () {
  'use strict';

  const st = { usuario: null, rol: null, ciudades: [], nombres: {}, filtro: '', soloLibres: false, ocupado: false };

  const esc = s => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  const norm = s => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

  function inyectarEstilos() {
    if (document.getElementById('meEstilos')) return;
    const css = `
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
@media (max-width:700px){
  .me-wrap{padding:14px}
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

  async function cargar() {
    inyectarEstilos();
    const el = cont();
    if (!el) return;
    if (!st.ciudades.length) el.innerHTML = '<div class="me-cargando"><i class="fa-solid fa-spinner fa-spin"></i> Cargando…</div>';
    try {
      const { data: { user } } = await sb.auth.getUser();
      st.usuario = user;
      const [resPerfil, resCiudades] = await Promise.all([
        sb.from('perfiles').select('rol').eq('id', user?.id).maybeSingle(),
        sb.from('ciudades').select('id, ciudad, municipalidad, dpto, responsable_id').eq('activo', true).order('ciudad'),
      ]);
      if (resCiudades.error) throw resCiudades.error;
      st.rol = resPerfil.data?.rol || null;
      st.ciudades = resCiudades.data || [];

      // Nombres de los responsables (para "Asignada a …")
      const ids = [...new Set(st.ciudades.map(c => c.responsable_id).filter(Boolean))];
      st.nombres = {};
      if (ids.length) {
        const { data: perfiles } = await sb.from('perfiles').select('id, nombre').in('id', ids);
        (perfiles || []).forEach(p => { st.nombres[p.id] = p.nombre; });
      }
      render();
    } catch (err) {
      el.innerHTML = `<div class="me-vacio">No se pudo cargar Mi espacio.<br><small>${esc(err.message || err)}</small></div>`;
    }
  }

  function render() {
    const el = cont();
    if (!el) return;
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
      // El admin puede ver la ayuda memoria de cualquier ciudad con responsable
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

    el.innerHTML = `
      <div class="me-wrap">
        <p class="me-intro">Tu espacio personal. Aquí eliges las ciudades que tienes a cargo y llevas su ayuda memoria.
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

    const buscar = document.getElementById('meBuscar');
    buscar.addEventListener('input', () => {
      st.filtro = buscar.value;
      const pos = buscar.selectionStart;
      render();
      const b = document.getElementById('meBuscar');
      b.focus(); b.setSelectionRange(pos, pos);
    });
    document.getElementById('meSoloLibres').addEventListener('change', e => { st.soloLibres = e.target.checked; render(); });
  }

  async function accion(tipo, id) {
    const c = st.ciudades.find(x => x.id === id);
    if (!c) return;
    if (tipo === 'ayuda') { AyudaMemoria.abrirCiudad(id); return; }
    if (st.ocupado) return;

    if (tipo === 'soltar' && !confirm(`¿Soltar ${c.ciudad}?\n\nDejarás de ser su responsable. Su ayuda memoria se conserva y la verá quien la elija después.`)) return;

    st.ocupado = true;
    document.querySelectorAll('#miEspacioBody .me-btn').forEach(b => { b.disabled = true; });
    const { error } = tipo === 'tomar'
      ? await sb.rpc('tomar_ciudad', { p_ciudad_id: id })
      : await sb.rpc('soltar_ciudad', { p_ciudad_id: id });
    st.ocupado = false;
    if (error) alert(error.message || 'No se pudo completar la acción.');
    await cargar();
  }

  // Un solo listener para todos los botones de la vista
  document.addEventListener('click', e => {
    const b = e.target.closest('#miEspacioBody [data-acc]');
    if (!b || b.disabled) return;
    accion(b.dataset.acc, Number(b.dataset.id));
  });

  window.MiEspacio = { cargar };
})();
