/* =============================================
   PLATAFORMA DFPM — Ayuda memoria por eje
   - Una sola ayuda memoria por eje (tabla ayudas_memoria, ligada por eje_id).
   - Ver: cualquier usuario con sesión. Editar: admin o quien creó el eje.
   - Filas libres: título + párrafo o viñetas (una por línea).
   - Descarga en PDF (impresión del navegador) y Word (.docx).
   Uso: AyudaMemoria.abrir('Nombre del eje')
   Necesita la variable global `sb` (cliente de Supabase) de la página.
   ============================================= */
(function () {
  'use strict';

  const MODELO = [
    { titulo: 'Antecedentes / base legal',   tipo: 'lista', contenido: '' },
    { titulo: 'Objetivo de la intervención', tipo: 'texto', contenido: '' },
    { titulo: 'Descripción técnica',         tipo: 'lista', contenido: '' },
    { titulo: 'Monto de inversión y fuente', tipo: 'texto', contenido: '' },
    { titulo: 'Beneficiarios',               tipo: 'texto', contenido: '' },
    { titulo: 'Estado situacional actual',   tipo: 'lista', contenido: '' },
    { titulo: 'Próximo hito',                tipo: 'texto', contenido: '' },
  ];
  // Modelo para la ayuda memoria de una ciudad (Mi espacio)
  const MODELO_CIUDAD = [
    { titulo: 'Datos de la municipalidad (autoridades y contactos)', tipo: 'lista', contenido: '' },
    { titulo: 'Antecedentes',                                       tipo: 'lista', contenido: '' },
    { titulo: 'Intervenciones / proyectos en curso',                tipo: 'lista', contenido: '' },
    { titulo: 'Acuerdos y compromisos',                             tipo: 'lista', contenido: '' },
    { titulo: 'Estado situacional actual',                          tipo: 'lista', contenido: '' },
    { titulo: 'Próximos pasos',                                     tipo: 'lista', contenido: '' },
  ];
  const DOCX_URL = 'https://cdn.jsdelivr.net/npm/docx@8.5.0/build/index.umd.js';

  // modo 'eje': tabla ayudas_memoria (por eje_id) · modo 'ciudad': tabla ayudas_memoria_ciudad (por ciudad_id)
  const MODOS = {
    eje:    { tabla: 'ayudas_memoria',        clave: 'eje_id',
              vacio: 'Este eje aún no tiene ayuda memoria.',
              sinPermiso: 'Solo el administrador, el director, un coordinador o quien creó el eje puede crearla.',
              quienEdita: 'Solo el administrador, el director, un coordinador o quien creó el eje puede editar.' },
    ciudad: { tabla: 'ayudas_memoria_ciudad', clave: 'ciudad_id',
              vacio: 'Esta ciudad aún no tiene ayuda memoria.',
              sinPermiso: 'Solo el responsable de la ciudad o el administrador puede crearla.',
              quienEdita: 'La ven y editan el responsable actual de la ciudad y el administrador. Si la ciudad pasa a otra persona, la ayuda memoria pasa con ella.' },
  };

  const st = {
    modo: 'eje',
    eje: null,          // { id, nombre, creado_por, url_ayuda }  (en modo ciudad: { id, nombre })
    registro: null,     // fila de ayudas_memoria o null
    secciones: [],      // copia de trabajo
    puedeEditar: false,
    editando: false,
    usuario: null,
    perfil: null,
  };

  const esc = s => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  const lineas = t => String(t || '').split('\n').map(l => l.replace(/^\s*[-•–]\s*/, '').trim()).filter(Boolean);
  const clonar = arr => arr.map(s => ({ titulo: s.titulo || '', tipo: s.tipo === 'lista' ? 'lista' : 'texto', contenido: s.contenido || '' }));
  const fmtFecha = iso => {
    if (!iso) return '';
    const d = new Date(iso);
    return d.toLocaleDateString('es-PE', { day: '2-digit', month: '2-digit', year: 'numeric' }) + ' ' +
           d.toLocaleTimeString('es-PE', { hour: '2-digit', minute: '2-digit' });
  };

  // ── Estilos (usan los colores del tema, con valores por defecto) ──
  function inyectarEstilos() {
    if (document.getElementById('amEstilos')) return;
    const css = `
.am-overlay{position:fixed;inset:0;background:rgba(32,33,36,.45);z-index:3000;display:none;align-items:center;justify-content:center;padding:16px}
.am-overlay.abierto{display:flex}
.am-card{background:var(--surface,#fff);color:var(--text,#202124);width:min(920px,100%);max-height:92vh;border-radius:12px;display:flex;flex-direction:column;box-shadow:var(--shadow-2,0 4px 16px rgba(0,0,0,.2));font-family:Roboto,Arial,sans-serif}
.am-head{display:flex;align-items:flex-start;justify-content:space-between;gap:12px;padding:18px 22px;border-bottom:1px solid var(--line,#dadce0);flex-wrap:wrap}
.am-titulo{font-size:20px;font-weight:400}
.am-sub{font-size:13px;color:var(--text-2,#5f6368);margin-top:2px}
.am-acciones{display:flex;gap:8px;align-items:center;flex-wrap:wrap}
.am-btn{display:inline-flex;align-items:center;gap:6px;border:1px solid var(--line,#dadce0);background:var(--surface,#fff);color:var(--primary-ink,#1967d2);border-radius:18px;padding:6px 14px;font-size:13px;font-weight:500;cursor:pointer;font-family:inherit}
.am-btn:hover{background:var(--hover,#f1f3f4)}
.am-btn.prim{background:var(--primary,#1a73e8);border-color:var(--primary,#1a73e8);color:var(--on-primary,#fff)}
.am-btn.prim:hover{background:var(--primary-hover,#1765cc)}
.am-btn.peligro{color:var(--bad,#c5221f)}
.am-btn:disabled{opacity:.5;cursor:default}
.am-x{border:none;background:none;font-size:18px;color:var(--text-2,#5f6368);cursor:pointer;padding:4px 8px;border-radius:50%}
.am-x:hover{background:var(--hover,#f1f3f4)}
.am-body{padding:20px 22px;overflow-y:auto;flex:1}
.am-foot{padding:12px 22px;border-top:1px solid var(--line,#dadce0);display:flex;justify-content:space-between;align-items:center;gap:12px;flex-wrap:wrap;font-size:12px;color:var(--text-2,#5f6368)}
.am-foot a{color:var(--primary-ink,#1967d2)}
.am-doc{width:100%;border-collapse:collapse;font-size:14px;line-height:1.45}
.am-doc td{border:1px solid var(--line-strong,#bdc1c6);padding:8px 10px;vertical-align:top}
.am-doc td.am-k{width:28%;font-weight:700;background:var(--hover,#f1f3f4)}
.am-doc td.am-eje{font-weight:700;font-size:15px;text-align:center;background:var(--primary-soft,#e8f0fe);color:var(--primary-ink,#1967d2)}
.am-doc ul{margin:0;padding-left:20px;list-style:circle}
.am-doc li{margin:0 0 3px}
.am-doc p{margin:0;white-space:pre-wrap}
.am-vacio{text-align:center;padding:40px 10px;color:var(--text-2,#5f6368)}
.am-vacio p{margin:0 0 14px}
.am-fila{border:1px solid var(--line,#dadce0);border-radius:10px;padding:12px;margin-bottom:12px;background:var(--surface,#fff)}
.am-fila-top{display:flex;gap:8px;align-items:center;margin-bottom:8px;flex-wrap:wrap}
.am-fila input,.am-fila select,.am-fila textarea{font-family:inherit;font-size:14px;color:var(--text,#202124);background:var(--surface,#fff);border:1px solid var(--line,#dadce0);border-radius:6px;padding:7px 9px}
.am-fila input{flex:1;min-width:180px;font-weight:700}
.am-fila textarea{width:100%;min-height:84px;resize:vertical;box-sizing:border-box;line-height:1.45}
.am-ico{border:none;background:none;color:var(--text-2,#5f6368);cursor:pointer;padding:6px 8px;border-radius:50%;font-size:13px}
.am-ico:hover{background:var(--hover,#f1f3f4)}
.am-ico.del:hover{color:var(--bad,#c5221f)}
.am-ayuda{font-size:12px;color:var(--text-2,#5f6368);margin:-2px 0 6px}
.am-aviso{display:flex;gap:8px;align-items:flex-start;background:var(--primary-soft,#e8f0fe);color:var(--tip-ink,#174ea6);border-radius:8px;padding:10px 12px;font-size:13px;line-height:1.45;margin-bottom:14px}
.am-aviso i{margin-top:2px}
.am-cargando{padding:40px;text-align:center;color:var(--text-2,#5f6368)}
@media (max-width:600px){.am-doc td.am-k{width:36%}.am-head{padding:14px 16px}.am-body{padding:14px 16px}}
`;
    const s = document.createElement('style');
    s.id = 'amEstilos';
    s.textContent = css;
    document.head.appendChild(s);
  }

  function asegurarDOM() {
    inyectarEstilos();
    if (document.getElementById('amOverlay')) return;
    const ov = document.createElement('div');
    ov.id = 'amOverlay';
    ov.className = 'am-overlay';
    ov.innerHTML = `
      <div class="am-card" role="dialog" aria-modal="true" aria-labelledby="amTitulo">
        <div class="am-head">
          <div>
            <div class="am-titulo" id="amTitulo">Ayuda memoria</div>
            <div class="am-sub" id="amSub"></div>
          </div>
          <div class="am-acciones" id="amAcciones"></div>
        </div>
        <div class="am-body" id="amBody"></div>
        <div class="am-foot" id="amFoot"></div>
      </div>`;
    document.body.appendChild(ov);
    ov.addEventListener('mousedown', e => { if (e.target === ov) cerrar(); });
    document.addEventListener('keydown', e => {
      if (e.key === 'Escape' && ov.classList.contains('abierto')) { e.stopPropagation(); cerrar(); }
    }, true);
  }

  // ── Abrir / cerrar ──
  async function abrir(nombreEje) {
    if (!nombreEje) return;
    asegurarDOM();
    st.modo = 'eje';
    st.editando = false;
    document.getElementById('amSub').textContent = nombreEje;
    document.getElementById('amAcciones').innerHTML = botonCerrar();
    document.getElementById('amBody').innerHTML = '<div class="am-cargando"><i class="fa-solid fa-spinner fa-spin"></i> Cargando…</div>';
    document.getElementById('amFoot').innerHTML = '';
    document.getElementById('amOverlay').classList.add('abierto');
    document.body.style.overflow = 'hidden';

    try {
      const { data: { user } } = await sb.auth.getUser();
      st.usuario = user;
      const [resPerfil, resEje] = await Promise.all([
        sb.from('perfiles').select('nombre, rol, direccion').eq('id', user?.id).maybeSingle(),
        sb.from('ejes').select('id, nombre, creado_por, url_ayuda, direccion').eq('nombre', nombreEje).maybeSingle(),
      ]);
      st.perfil = resPerfil.data || null;
      st.eje = resEje.data || null;
      if (!st.eje) {
        document.getElementById('amBody').innerHTML = '<div class="am-vacio"><p>No se encontró el eje en el catálogo.</p></div>';
        return;
      }
      const resAM = await sb.from('ayudas_memoria').select('*').eq('eje_id', st.eje.id).maybeSingle();
      if (resAM.error) throw resAM.error;
      st.registro = resAM.data || null;
      // Admin: todas. Director y creador del eje: solo si el eje es de su dirección (DFPM / DGI).
      st.puedeEditar = st.perfil?.rol === 'admin' || (user && st.perfil?.direccion === st.eje.direccion &&
        st.perfil?.rol !== 'ejecutivo' && (['director', 'coordinador'].includes(st.perfil?.rol) || st.eje.creado_por === user.id));
      render();
    } catch (err) {
      document.getElementById('amBody').innerHTML =
        `<div class="am-vacio"><p>No se pudo cargar la ayuda memoria.</p><p style="font-size:12px">${esc(err.message || err)}</p></div>`;
    }
  }

  // Ayuda memoria de una ciudad (Mi espacio). La ve/edita el responsable actual y el admin.
  async function abrirCiudad(ciudadId) {
    if (!ciudadId) return;
    asegurarDOM();
    st.modo = 'ciudad';
    st.editando = false;
    document.getElementById('amSub').textContent = '';
    document.getElementById('amAcciones').innerHTML = botonCerrar();
    document.getElementById('amBody').innerHTML = '<div class="am-cargando"><i class="fa-solid fa-spinner fa-spin"></i> Cargando…</div>';
    document.getElementById('amFoot').innerHTML = '';
    document.getElementById('amOverlay').classList.add('abierto');
    document.body.style.overflow = 'hidden';

    try {
      const { data: { user } } = await sb.auth.getUser();
      st.usuario = user;
      const [resPerfil, resCiudad] = await Promise.all([
        sb.from('perfiles').select('nombre, rol').eq('id', user?.id).maybeSingle(),
        sb.from('ciudades').select('id, ciudad, municipalidad, dpto, responsable_id').eq('id', ciudadId).maybeSingle(),
      ]);
      st.perfil = resPerfil.data || null;
      const c = resCiudad.data;
      if (!c) {
        document.getElementById('amBody').innerHTML = '<div class="am-vacio"><p>No se encontró la ciudad.</p></div>';
        return;
      }
      st.eje = { id: c.id, nombre: `${c.ciudad} — ${c.municipalidad}` };
      document.getElementById('amSub').textContent = `${c.ciudad} · ${c.dpto}`;
      st.puedeEditar = st.perfil?.rol === 'admin' || (user && c.responsable_id === user.id);
      if (!st.puedeEditar) {
        document.getElementById('amBody').innerHTML = '<div class="am-vacio"><p>Solo el responsable de esta ciudad o el administrador pueden ver su ayuda memoria.</p></div>';
        return;
      }
      const resAM = await sb.from('ayudas_memoria_ciudad').select('*').eq('ciudad_id', c.id).maybeSingle();
      if (resAM.error) throw resAM.error;
      st.registro = resAM.data || null;
      render();
    } catch (err) {
      document.getElementById('amBody').innerHTML =
        `<div class="am-vacio"><p>No se pudo cargar la ayuda memoria.</p><p style="font-size:12px">${esc(err.message || err)}</p></div>`;
    }
  }

  function cerrar() {
    if (st.editando && !confirm('Hay cambios sin guardar. ¿Cerrar de todos modos?')) return;
    st.editando = false;
    const ov = document.getElementById('amOverlay');
    if (ov) ov.classList.remove('abierto');
    const otroModal = [...document.querySelectorAll('.modal')].some(m => m.getAttribute('aria-hidden') === 'false');
    if (!otroModal) document.body.style.overflow = '';
  }

  const botonCerrar = () => `<button class="am-x" title="Cerrar" onclick="AyudaMemoria.cerrar()"><i class="fa-solid fa-xmark"></i></button>`;

  function render() { st.editando ? renderEditor() : renderVista(); }

  // ── Vista ──
  function tablaHTML(secciones, nombreEje) {
    const filas = secciones.map(s => {
      const cuerpo = s.tipo === 'lista'
        ? `<ul>${lineas(s.contenido).map(l => `<li>${esc(l)}</li>`).join('')}</ul>`
        : `<p>${esc(s.contenido)}</p>`;
      return `<tr><td class="am-k">${esc(s.titulo)}</td><td>${cuerpo}</td></tr>`;
    }).join('');
    return `<table class="am-doc"><tr><td class="am-eje" colspan="2">${esc(nombreEje)}</td></tr>${filas}</table>`;
  }

  function renderVista() {
    const acc = [];
    if (st.registro) {
      if (st.puedeEditar) acc.push(`<button class="am-btn" onclick="AyudaMemoria._editar()"><i class="fa-solid fa-pen"></i> Editar</button>`);
      acc.push(`<button class="am-btn" onclick="AyudaMemoria._pdf()"><i class="fa-solid fa-file-pdf"></i> PDF</button>`);
      acc.push(`<button class="am-btn" id="amBtnWord" onclick="AyudaMemoria._word()"><i class="fa-solid fa-file-word"></i> Word</button>`);
    }
    acc.push(botonCerrar());
    document.getElementById('amAcciones').innerHTML = acc.join('');

    const body = document.getElementById('amBody');
    if (!st.registro) {
      body.innerHTML = `<div class="am-vacio">
        <p>${MODOS[st.modo].vacio}</p>
        ${st.puedeEditar
          ? `<button class="am-btn prim" onclick="AyudaMemoria._crear()"><i class="fa-solid fa-plus"></i> Crear con el modelo</button>`
          : `<p style="font-size:12px">${MODOS[st.modo].sinPermiso}</p>`}
      </div>`;
    } else {
      body.innerHTML = tablaHTML(st.registro.secciones || [], st.eje.nombre);
    }
    renderPie();
  }

  function renderPie() {
    const partes = [];
    if (st.registro?.updated_at) {
      partes.push(`Última actualización: ${esc(fmtFecha(st.registro.updated_at))}${st.registro.actualizado_por_nombre ? ' · ' + esc(st.registro.actualizado_por_nombre) : ''}`);
    }
    document.getElementById('amFoot').innerHTML = `<span>${partes.join('')}</span>`;
  }

  // ── Editor ──
  function renderEditor() {
    document.getElementById('amAcciones').innerHTML = botonCerrar();
    const n = st.secciones.length;
    const filas = st.secciones.map((s, i) => `
      <div class="am-fila">
        <div class="am-fila-top">
          <input type="text" data-i="${i}" data-campo="titulo" value="${esc(s.titulo)}" placeholder="Título de la fila (ej.: Riesgos)"/>
          <select data-i="${i}" data-campo="tipo" title="Formato">
            <option value="texto" ${s.tipo === 'texto' ? 'selected' : ''}>Párrafo</option>
            <option value="lista" ${s.tipo === 'lista' ? 'selected' : ''}>Viñetas</option>
          </select>
          <button class="am-ico" title="Subir" ${i === 0 ? 'disabled' : ''} onclick="AyudaMemoria._mover(${i},-1)"><i class="fa-solid fa-arrow-up"></i></button>
          <button class="am-ico" title="Bajar" ${i === n - 1 ? 'disabled' : ''} onclick="AyudaMemoria._mover(${i},1)"><i class="fa-solid fa-arrow-down"></i></button>
          <button class="am-ico del" title="Eliminar fila" onclick="AyudaMemoria._quitar(${i})"><i class="fa-solid fa-trash"></i></button>
        </div>
        ${s.tipo === 'lista' ? '<div class="am-ayuda">Escribe una viñeta por línea.</div>' : ''}
        <textarea data-i="${i}" data-campo="contenido" placeholder="${s.tipo === 'lista' ? 'Una viñeta por línea' : 'Texto'}">${esc(s.contenido)}</textarea>
      </div>`).join('');

    document.getElementById('amBody').innerHTML = `
      <div class="am-aviso"><i class="fa-solid fa-circle-info"></i>
        La ayuda memoria guarda <b>solo texto</b>: no se pueden agregar imágenes ni archivos, para no llenar la base de datos.
        Si necesitas adjuntar fotos o planos, súbelos al Repositorio.</div>
      ${filas || '<div class="am-vacio"><p>Sin filas. Agrega una.</p></div>'}
      <button class="am-btn" onclick="AyudaMemoria._agregar()"><i class="fa-solid fa-plus"></i> Agregar fila</button>`;

    // Al cambiar el formato, redibujar (para mostrar u ocultar la ayuda de viñetas)
    document.querySelectorAll('#amBody select[data-campo="tipo"]').forEach(sel =>
      sel.addEventListener('change', () => { leerEditor(); renderEditor(); }));

    document.getElementById('amFoot').innerHTML = `
      <span>${MODOS[st.modo].quienEdita}</span>
      <span class="am-acciones">
        <button class="am-btn" onclick="AyudaMemoria._cancelar()">Cancelar</button>
        <button class="am-btn prim" id="amBtnGuardar" onclick="AyudaMemoria._guardar()"><i class="fa-solid fa-floppy-disk"></i> Guardar</button>
      </span>`;
  }

  // Pasa lo escrito en pantalla a st.secciones (antes de redibujar o guardar)
  function leerEditor() {
    document.querySelectorAll('#amBody [data-i]').forEach(el => {
      const i = +el.dataset.i, campo = el.dataset.campo;
      if (st.secciones[i]) st.secciones[i][campo] = el.value;
    });
  }

  function editar() { st.secciones = clonar(st.registro?.secciones || []); st.editando = true; render(); }
  function crear()  { st.secciones = clonar(st.modo === 'ciudad' ? MODELO_CIUDAD : MODELO); st.editando = true; render(); }
  function cancelar() {
    if (!confirm('¿Descartar los cambios?')) return;
    st.editando = false; render();
  }
  function agregar() {
    leerEditor();
    st.secciones.push({ titulo: '', tipo: 'texto', contenido: '' });
    renderEditor();
    const ins = document.querySelectorAll('#amBody input[data-campo="titulo"]');
    ins[ins.length - 1]?.focus();
  }
  function quitar(i) {
    leerEditor();
    const t = st.secciones[i]?.titulo || 'esta fila';
    if (!confirm(`¿Eliminar la fila "${t}"?`)) return;
    st.secciones.splice(i, 1);
    renderEditor();
  }
  function mover(i, d) {
    leerEditor();
    const j = i + d;
    if (j < 0 || j >= st.secciones.length) return;
    [st.secciones[i], st.secciones[j]] = [st.secciones[j], st.secciones[i]];
    renderEditor();
  }

  async function guardar() {
    leerEditor();
    const secciones = st.secciones
      .map(s => ({ titulo: s.titulo.trim(), tipo: s.tipo, contenido: s.contenido.replace(/\s+$/, '') }))
      .filter(s => s.titulo || s.contenido.trim());
    if (secciones.some(s => !s.titulo)) { alert('Cada fila con texto necesita un título.'); return; }

    const btn = document.getElementById('amBtnGuardar');
    if (btn) { btn.disabled = true; btn.textContent = 'Guardando…'; }

    const datos = {
      secciones,
      actualizado_por: st.usuario?.id || null,
      actualizado_por_nombre: st.perfil?.nombre || st.usuario?.email || null,
      updated_at: new Date().toISOString(),
    };
    const { tabla, clave } = MODOS[st.modo];
    const q = st.registro
      ? sb.from(tabla).update(datos).eq('id', st.registro.id).select().single()
      : sb.from(tabla).insert({ ...datos, [clave]: st.eje.id }).select().single();
    const { data, error } = await q;

    if (error) {
      if (btn) { btn.disabled = false; btn.innerHTML = '<i class="fa-solid fa-floppy-disk"></i> Guardar'; }
      alert('No se pudo guardar: ' + error.message);
      return;
    }
    st.registro = data;
    st.editando = false;
    render();
  }

  // ── PDF (impresión del navegador → "Guardar como PDF") ──
  function pdf() {
    if (!st.registro) return;
    const titulo = `Ayuda memoria - ${st.eje.nombre}`;
    const html = `<!doctype html><html lang="es"><head><meta charset="utf-8"><title>${esc(titulo)}</title>
<style>
@page{size:A4;margin:18mm 16mm}
body{font-family:Arial,Helvetica,sans-serif;font-size:10.5pt;color:#000}
h1{font-size:13pt;margin:0 0 10px;text-align:center}
table{width:100%;border-collapse:collapse}
td{border:1px solid #000;padding:6px 8px;vertical-align:top}
td.k{width:28%;font-weight:bold;background:#f2f2f2}
td.eje{font-weight:bold;text-align:center;background:#e8e8e8}
ul{margin:0;padding-left:18px;list-style:circle}
li{margin:0 0 2px;text-align:justify}
p{margin:0;white-space:pre-wrap;text-align:justify}
.pie{margin-top:8px;font-size:8.5pt;color:#555}
tr{page-break-inside:avoid}
</style></head><body>
<h1>AYUDA MEMORIA</h1>
<table><tr><td class="eje" colspan="2">${esc(st.eje.nombre)}</td></tr>
${(st.registro.secciones || []).map(s => `<tr><td class="k">${esc(s.titulo)}</td><td>${
      s.tipo === 'lista' ? `<ul>${lineas(s.contenido).map(l => `<li>${esc(l)}</li>`).join('')}</ul>` : `<p>${esc(s.contenido)}</p>`
    }</td></tr>`).join('')}
</table>
<div class="pie">Actualizado: ${esc(fmtFecha(st.registro.updated_at))}${st.registro.actualizado_por_nombre ? ' · ' + esc(st.registro.actualizado_por_nombre) : ''}</div>
</body></html>`;

    const prev = document.getElementById('amPrintFrame');
    if (prev) prev.remove();
    const fr = document.createElement('iframe');
    fr.id = 'amPrintFrame';
    fr.style.cssText = 'position:fixed;right:0;bottom:0;width:0;height:0;border:0;visibility:hidden';
    document.body.appendChild(fr);
    const d = fr.contentWindow.document;
    d.open(); d.write(html); d.close();
    setTimeout(() => { fr.contentWindow.focus(); fr.contentWindow.print(); }, 250);
  }

  // ── Word (.docx) ──
  function cargarDocx() {
    if (window.docx) return Promise.resolve(window.docx);
    return new Promise((ok, mal) => {
      const s = document.createElement('script');
      s.src = DOCX_URL;
      s.onload = () => window.docx ? ok(window.docx) : mal(new Error('La librería de Word no cargó.'));
      s.onerror = () => mal(new Error('No se pudo descargar la librería de Word. Revisa tu conexión.'));
      document.head.appendChild(s);
    });
  }

  async function word() {
    if (!st.registro) return;
    const btn = document.getElementById('amBtnWord');
    if (btn) { btn.disabled = true; btn.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i> Word'; }
    try {
      const D = await cargarDocx();
      const { Document, Packer, Paragraph, TextRun, Table, TableRow, TableCell, WidthType, ShadingType, AlignmentType, BorderStyle } = D;
      const borde = { style: BorderStyle.SINGLE, size: 4, color: '000000' };
      const bordes = { top: borde, bottom: borde, left: borde, right: borde };
      const margen = { top: 80, bottom: 80, left: 110, right: 110 };

      const filaEje = new TableRow({
        children: [new TableCell({
          columnSpan: 2, borders: bordes, margins: margen,
          shading: { type: ShadingType.CLEAR, color: 'auto', fill: 'E8E8E8' },
          children: [new Paragraph({ alignment: AlignmentType.CENTER, children: [new TextRun({ text: st.eje.nombre, bold: true })] })],
        })],
      });

      const filas = (st.registro.secciones || []).map(s => {
        const contenido = s.tipo === 'lista'
          ? lineas(s.contenido).map(l => new Paragraph({ text: l, bullet: { level: 0 }, alignment: AlignmentType.JUSTIFIED, spacing: { after: 40 } }))
          : String(s.contenido || '').split('\n').map(l => new Paragraph({ text: l, alignment: AlignmentType.JUSTIFIED }));
        return new TableRow({
          cantSplit: true,
          children: [
            new TableCell({
              width: { size: 28, type: WidthType.PERCENTAGE }, borders: bordes, margins: margen,
              shading: { type: ShadingType.CLEAR, color: 'auto', fill: 'F2F2F2' },
              children: [new Paragraph({ children: [new TextRun({ text: s.titulo, bold: true })] })],
            }),
            new TableCell({
              width: { size: 72, type: WidthType.PERCENTAGE }, borders: bordes, margins: margen,
              children: contenido.length ? contenido : [new Paragraph('')],
            }),
          ],
        });
      });

      const doc = new Document({
        styles: { default: { document: { run: { font: 'Arial', size: 21 } } } },
        sections: [{
          properties: { page: { margin: { top: 1000, bottom: 1000, left: 900, right: 900 } } },
          children: [
            new Paragraph({ alignment: AlignmentType.CENTER, spacing: { after: 200 }, children: [new TextRun({ text: 'AYUDA MEMORIA', bold: true, size: 26 })] }),
            new Table({ width: { size: 100, type: WidthType.PERCENTAGE }, rows: [filaEje, ...filas] }),
            new Paragraph({
              spacing: { before: 160 },
              children: [new TextRun({
                text: `Actualizado: ${fmtFecha(st.registro.updated_at)}${st.registro.actualizado_por_nombre ? ' · ' + st.registro.actualizado_por_nombre : ''}`,
                size: 16, color: '555555',
              })],
            }),
          ],
        }],
      });

      const blob = await Packer.toBlob(doc);
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = `Ayuda memoria - ${st.eje.nombre.replace(/[\\/:*?"<>|]/g, '-')}.docx`;
      document.body.appendChild(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(a.href), 2000);
    } catch (err) {
      alert('No se pudo generar el Word: ' + (err.message || err));
    } finally {
      if (btn) { btn.disabled = false; btn.innerHTML = '<i class="fa-solid fa-file-word"></i> Word'; }
    }
  }

  window.AyudaMemoria = {
    abrir, abrirCiudad, cerrar,
    _editar: editar, _crear: crear, _cancelar: cancelar, _guardar: guardar,
    _agregar: agregar, _quitar: quitar, _mover: mover,
    _pdf: pdf, _word: word,
  };
})();
