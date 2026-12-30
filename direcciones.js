/* =============================================
   PLATAFORMA DFPM — Direcciones (DFPM / DGI)
   Lo usan index.html, reportes.html y gantt.html. Hace dos cosas:
   1) Selector DFPM / DGI / Ambas: qué dirección se está mirando.
   2) Reglas para mostrar u ocultar botones según rol + dirección.
   OJO: el candado real está en Supabase (supabase/direcciones.sql). Esto solo evita
   mostrar botones que la base igual rechazaría.
   ============================================= */
(function () {
  const OPCIONES = [['DFPM', 'DFPM'], ['DGI', 'DGI'], ['', 'Ambas']];
  // Programas de DFPM (columna ejes.programa). DGI todavía no los usa.
  const PROGRAMAS = [['PMUS', 'PMUS'], ['PRR', 'PRR'], ['PIMAS', 'PIMAS'], ['OTRAS', 'Otras asistencias técnicas']];
  let programa = '', selPrograma = null;
  const CLAVE = 'dfpm-direccion';   // sessionStorage: se recuerda solo en esta pestaña
  let perfil = null, actual = '', grupo = null, alCambiar = null;

  const deEje = e => e?.direccion || 'DFPM';

  function pintar() {
    grupo?.querySelectorAll('button').forEach(b =>
      b.setAttribute('aria-pressed', String(b.dataset.dir === actual)));
    selPrograma?.classList.toggle('dir-oculto', actual !== 'DFPM');
  }

  function poner(dir) {
    actual = dir;
    try { sessionStorage.setItem(CLAVE, dir); } catch (e) {}
    pintar();
  }

  window.Dir = {
    get actual() { return actual; },
    poner, deEje, PROGRAMAS,
    programaDe: e => e?.programa || 'OTRAS',

    // Empieza en lo último que se miró; si no hay nada, en la dirección del usuario
    iniciar(p) {
      perfil = p || null;
      let v = null;
      try { v = sessionStorage.getItem(CLAVE); } catch (e) {}
      actual = OPCIONES.some(o => o[0] === v) ? v
             : perfil?.rol === 'ejecutivo' ? '' : (perfil?.direccion || '');
      pintar();
    },

    // conPrograma: agrega al lado una lista para filtrar por programa (Reportes y Cronograma)
    montar(contenedor, cb, conPrograma) {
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
      if (conPrograma) {
        contenedor.classList.add('dir-fila');
        selPrograma = document.createElement('select');
        selPrograma.setAttribute('aria-label', 'Programa');
        selPrograma.innerHTML = '<option value="">Todos los programas</option>' +
          PROGRAMAS.map(([v, t]) => `<option value="${v}">${t}</option>`).join('');
        selPrograma.addEventListener('change', () => { programa = selPrograma.value; alCambiar?.(); });
        contenedor.append(selPrograma);
      }
      pintar();
    },

    // Deja solo los ejes y actividades de la dirección que se está mirando
    filtrar(ejes, acts) {
      if (!actual) return { ejes, acts };
      const porNombre = new Map(ejes.map(e => [e.nombre, e]));
      const enPrograma = e => !programa || actual !== 'DFPM' || Dir.programaDe(e) === programa;
      const dirDe = new Map(ejes.map(e => [e.nombre, deEje(e)]));
      return {
        ejes: ejes.filter(e => deEje(e) === actual && enPrograma(e)),
        acts: acts.filter(r => {
          const n = (r.actividad_general || '').trim();
          return (dirDe.get(n) || 'DFPM') === actual && enPrograma(porNombre.get(n));
        }),
      };
    },

    // ¿Puede registrar cosas en esa dirección?
    puedeGrabar(dir) {
      if (!perfil || perfil.activo === false || perfil.rol === 'ejecutivo') return false;
      return perfil.rol === 'admin' || perfil.direccion === dir;
    },
    // ¿Puede EDITAR algo que creó "creador"? Admin: todo. Director y coordinador: todo lo de su dirección. Técnico: lo suyo.
    puedeGestionar(dir, creador) {
      if (!this.puedeGrabar(dir)) return false;
      return ['admin', 'director', 'coordinador'].includes(perfil.rol) || (!!creador && creador === perfil.id);
    },
    // ¿Puede BORRARLO? Igual, salvo el coordinador, que borra solo lo suyo
    puedeBorrar(dir, creador) {
      return this.puedeGestionar(dir, creador) && (perfil.rol !== 'coordinador' || creador === perfil.id);
    },
    // Información interna de una dirección (documentos STD): su equipo, el admin y el ejecutivo
    veInterno(dir) { return ['admin', 'ejecutivo'].includes(perfil?.rol) || perfil?.direccion === dir; },
    // Dirección en la que se crea algo nuevo (null = no puede crear en lo que está mirando)
    paraCrear() {
      const dir = actual || perfil?.direccion || 'DFPM';
      return this.puedeGrabar(dir) ? dir : null;
    },
    usaMiEspacio() {
      return perfil?.rol === 'admin' ||
        (['director', 'coordinador', 'tecnico'].includes(perfil?.rol) && perfil?.direccion === 'DFPM');
    },
    chip(dir) { return `<span class="dir-chip" data-dir="${dir}">${dir}</span>`; },
    chipSoloLectura() { return '<span class="dir-chip dir-lectura"><i class="fa-solid fa-eye"></i> Solo lectura</span>'; },
  };

  // Solo deja pasar enlaces http(s): evita que alguien guarde "javascript:..." como enlace
  window.urlSegura = u => /^https?:\/\//i.test(String(u || '').trim()) ? String(u).trim() : '#';

  const css = document.createElement('style');
  css.textContent = `
    .dir-grupo { display:inline-flex; flex-shrink:0; border:1px solid var(--line); border-radius:999px; overflow:hidden; background:var(--surface); }
    .dir-grupo button { height:36px; padding:0 14px; border:0; border-left:1px solid var(--line); background:transparent; color:var(--text-2); font:500 14px/1 inherit; font-family:inherit; cursor:pointer; }
    .dir-grupo button:first-child { border-left:0; }
    .dir-grupo button:hover { background:var(--hover); }
    .dir-grupo button[aria-pressed="true"] { background:var(--primary-soft); color:var(--primary-ink); }
    .dir-grupo button:focus-visible { outline:2px solid var(--primary); outline-offset:-2px; }
    .dir-fila { display:inline-flex; gap:8px; align-items:center; flex-wrap:wrap; }
    .dir-oculto { display:none !important; }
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
