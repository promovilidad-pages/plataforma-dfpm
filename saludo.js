// =============================================
// PLATAFORMA DFPM — Saludo de bienvenida (estilo Claude)
// 2026-12-11. Línea fija en el encabezado, encima del título de la vista:
//   ☾  Buenas noches, Christian · Cerremos el día dejando todo al día.
// Saludo según la hora, primer nombre del usuario y una frase al azar
// (distinta para administración). Cambia cada vez que se entra.
// · Solo lee el nombre y el rol que app.js ya cargó: no consulta ni escribe en Supabase.
// · Si algo falla, la línea queda oculta: nunca interrumpe la carga de la plataforma.
// Para quitarlo: borrar este archivo, su <script> y el <div id="saludoLinea">
// en index.html, y la llamada a mostrarSaludo() en app.js.
// =============================================
(function () {
  // Frases neutras (sirven para cualquier persona)
  var FRASES = {
    manana: [
      'Empecemos el día con buen ritmo.',
      'Un café y a revisar cómo van los ejes.',
      'Hoy es un buen día para registrar avances.'
    ],
    tarde: [
      'Sigamos avanzando esta tarde.',
      'Buen momento para poner al día las actividades.',
      'La tarde también cuenta para el POI.'
    ],
    noche: [
      'Trabajando hasta tarde: no olvides descansar.',
      'Cerremos el día dejando todo al día.',
      'Gracias por el esfuerzo de hoy.'
    ],
    siempre: [
      'Qué bueno verte por aquí. ¿En qué avanzamos hoy?',
      'Tus ejes de trabajo te esperan.',
      'Cada avance que registras suma al equipo.',
      'Un paso más cerca de las metas del año.',
      'Revisemos cómo van las actividades.'
    ],
    admin: [
      'Hola, admin: tienes a la vista el avance de todo el equipo.',
      'Desde aquí puedes revisar ejes, usuarios y reportes.',
      'Todo listo para revisar cómo va cada eje.',
      'El panel de administración está a tu disposición.'
    ]
  };

  function momentoDelDia(h) {
    if (h >= 5 && h < 12)  return { clave: 'manana', saludo: 'Buenos días',   icono: 'fa-sun' };
    if (h >= 12 && h < 19) return { clave: 'tarde',  saludo: 'Buenas tardes', icono: 'fa-cloud-sun' };
    return                        { clave: 'noche',  saludo: 'Buenas noches', icono: 'fa-moon' };
  }

  // "christian barrazueta" -> "Christian"
  function primerNombre(nombre) {
    var p = String(nombre || '').trim().split(/\s+/)[0] || '';
    return p ? p.charAt(0).toUpperCase() + p.slice(1).toLowerCase() : '';
  }

  function alAzar(lista) { return lista[Math.floor(Math.random() * lista.length)]; }

  function esc(s) {
    return String(s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }

  function ponerEstilos() {
    if (document.getElementById('saludoEstilos')) return;
    var st = document.createElement('style');
    st.id = 'saludoEstilos';
    st.textContent =
      // Ocupa una fila completa dentro de .header-title (que es flex con salto de línea)
      '#saludoLinea{flex-basis:100%;display:flex;align-items:center;flex-wrap:wrap;gap:4px 8px;' +
      'margin-bottom:2px;font-size:13.5px;line-height:1.4;color:var(--text-2,#5f6368);animation:saludoEntra .4s ease}' +
      '#saludoLinea[hidden]{display:none}' +
      '#saludoLinea .saludo-ico{color:var(--primary,#1a73e8);font-size:13px;width:16px;text-align:center}' +
      '#saludoLinea .saludo-tit{font-family:var(--serif,Georgia,serif);font-size:15.5px;font-weight:500;color:var(--text,#202124);letter-spacing:-.005em}' +
      '#saludoLinea .saludo-sep{color:var(--text-3,#80868b)}' +
      '#saludoLinea .saludo-chip{padding:1px 8px;border-radius:999px;font-size:11px;font-weight:600;' +
      'background:var(--primary-soft,#e8f0fe);color:var(--primary-ink,#1967d2)}' +
      '@keyframes saludoEntra{from{opacity:0;transform:translateY(-3px)}to{opacity:1;transform:none}}' +
      '@media (prefers-reduced-motion:reduce){#saludoLinea{animation:none}}' +
      // En pantallas chicas solo el saludo, sin la frase
      '@media (max-width:640px){#saludoLinea .saludo-sep,#saludoLinea .saludo-frase{display:none}}';
    document.head.appendChild(st);
  }

  // nombre: el del perfil (o el del correo); rol: 'admin', 'tecnico', etc.
  window.mostrarSaludo = function (nombre, rol) {
    try {
      var el = document.getElementById('saludoLinea');
      if (!el) return;

      var m = momentoDelDia(new Date().getHours());
      var esAdmin = rol === 'admin';
      var n = primerNombre(nombre);
      var titulo = n ? m.saludo + ', ' + n : m.saludo;
      var frase = alAzar((esAdmin ? FRASES.admin : FRASES.siempre).concat(FRASES[m.clave]));

      ponerEstilos();
      el.innerHTML =
        '<i class="fa-solid ' + m.icono + ' saludo-ico" aria-hidden="true"></i>' +
        '<span class="saludo-tit">' + esc(titulo) + '</span>' +
        '<span class="saludo-sep" aria-hidden="true">·</span>' +
        '<span class="saludo-frase">' + esc(frase) + '</span>' +
        (esAdmin ? '<span class="saludo-chip">Administración</span>' : '');
      el.hidden = false;
    } catch (e) { /* el saludo es decorativo: si falla, no se muestra */ }
  };
})();
