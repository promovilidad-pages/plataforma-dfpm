/* =============================================
   PLATAFORMA DFPM — Direcciones (DFPM / DGI)
   Lo usan index.html, reportes.html y gantt.html. Hace dos cosas:
   1) Selector DFPM / DGI / Todas: qué dirección se está mirando.
   2) Reglas para mostrar u ocultar botones según rol + dirección.
   OJO: el candado real está en Supabase (supabase/direcciones.sql). Esto solo evita
   mostrar botones que la base igual rechazaría.
   ============================================= */
(function () {
  const OPCIONES = [['DFPM', 'DFPM'], ['DGI', 'DGI'], ['', 'Todas']];
  const CLAVE = 'dfpm-direccion';   // sessionStorage: se recuerda solo en esta pestaña
  let perfil = null, actual = '', grupo = null, alCambiar = null;

  const deEje = e => e?.direccion || 'DFPM';

  function pintar() {
    grupo?.querySelectorAll('button').forEach(b =>
      b.setAttribute('aria-pressed', String(b.dataset.dir === actual)));
  }

  function poner(dir) {
    actual = dir;
    try { sessionStorage.setItem(CLAVE, dir); } catch (e) {}
    pintar();
  }

  window.Dir = {
    get actual() { return actual; },
    poner, deEje,

    // Empieza en lo último que se miró; si no hay nada, en la dirección del usuario
    iniciar(p) {
      perfil = p || null;
      let v = null;
      try { v = sessionStorage.getItem(CLAVE); } catch (e) {}
      actual = OPCIONES.some(o => o[0] === v) ? v
             : perfil?.rol === 'ejecutivo' ? '' : (perfil?.direccion || '');
      pintar();
    },

    montar(contenedor, cb) {
      if (!contenedor) return;
      alCambiar = cb;
      grupo = document.createElement('div');
      grupo.className = 'dir-grupo';
      grupo.setAttribute('role', 'group');
      grupo.setAttribute('aria-label', 'Dirección que se muestra');
      grupo.innerHTML = OPCIONES.map(([v, t]) => `<button type="button" data-dir="${v}">${t}</button>`).join('');
      grupo.addEventListener('click', ev => {
        const b = ev.target.closest('button');
        if (!b || b.dataset.dir === actual) return;
        poner(b.dataset.dir);
        alCambiar?.();
      });
      contenedor.prepend(grupo);
      pintar();
    },

    // Deja solo los ejes y actividades de la dirección que se está mirando
    filtrar(ejes, acts) {
      if (!actual) return { ejes, acts };
      const dirDe = new Map(ejes.map(e => [e.nombre, deEje(e)]));
      return {
        ejes: ejes.filter(e => deEje(e) === actual),
        acts: acts.filter(r => (dirDe.get((r.actividad_general || '').trim()) || 'DFPM') === actual),
      };
    },

    // ¿Puede registrar cosas en esa dirección?
    puedeGrabar(dir) {
      if (!perfil || perfil.activo === false || perfil.rol === 'ejecutivo') return false;
      return perfil.rol === 'admin' || perfil.direccion === dir;
    },
    // ¿Puede editar o borrar algo que creó "creador"? Admin: todo. Director: todo lo de su dirección. Técnico: lo suyo.
    puedeGestionar(dir, creador) {
      if (!this.puedeGrabar(dir)) return false;
      return perfil.rol === 'admin' || perfil.rol === 'director' || (!!creador && creador === perfil.id);
    },
    // Dirección en la que se crea algo nuevo (null = no puede crear en lo que está mirando)
    paraCrear() {
      const dir = actual || perfil?.direccion || 'DFPM';
      return this.puedeGrabar(dir) ? dir : null;
    },
    usaMiEspacio() {
      return perfil?.rol === 'admin' ||
        (['director', 'tecnico'].includes(perfil?.rol) && perfil?.direccion === 'DFPM');
    },
    chip(dir) { return `<span class="dir-chip" data-dir="${dir}">${dir}</span>`; },
    chipSoloLectura() { return '<span class="dir-chip dir-lectura"><i class="fa-solid fa-eye"></i> Solo lectura</span>'; },
  };

  const css = document.createElement('style');
  css.textContent = `
    .dir-grupo { display:inline-flex; flex-shrink:0; border:1px solid var(--line); border-radius:999px; overflow:hidden; background:var(--surface); }
    .dir-grupo button { height:36px; padding:0 14px; border:0; border-left:1px solid var(--line); background:transparent; color:var(--text-2); font:500 14px/1 inherit; font-family:inherit; cursor:pointer; }
    .dir-grupo button:first-child { border-left:0; }
    .dir-grupo button:hover { background:var(--hover); }
    .dir-grupo button[aria-pressed="true"] { background:var(--primary-soft); color:var(--primary-ink); }
    .dir-grupo button:focus-visible { outline:2px solid var(--primary); outline-offset:-2px; }
    .dir-chip { display:inline-flex; align-items:center; gap:4px; height:20px; padding:0 8px; border-radius:6px; font-size:12px; font-weight:500; white-space:nowrap; background:var(--primary-soft); color:var(--primary-ink); }
    .dir-chip[data-dir="DGI"] { background:var(--purple-bg); color:var(--purple); }
    .dir-chip.dir-lectura { background:var(--hover); color:var(--text-2); }
    /* En celular el selector va en su propia fila, para no apretar el título */
    @media (max-width: 768px) {
      .top-header:has(#dirSelector:not(.hidden)) { flex-wrap:wrap; row-gap:8px; }
      .top-header:has(#dirSelector:not(.hidden)) .header-actions { width:100%; justify-content:space-between; }
    }`;
  document.head.appendChild(css);
})();
