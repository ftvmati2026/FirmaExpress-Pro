/* FirmaExpress Pro · landing
   ─────────────────────────────────────────────
   TEXTOS FÁCILES DE EDITAR: contacto, mensajes de WhatsApp y planes.
   Cambiá acá y listo (no hace falta tocar el HTML).            */

var CONTACTO = {
  whatsapp: '5492615592708',               // sin +, sin espacios
  mensajes: {
    general:      'Hola! Vi FirmaExpress Pro en la web y quiero hacer una consulta.',
    videollamada: 'Hola! Quiero coordinar una videollamada de 10 minutos para ver FirmaExpress Pro.',
    prueba:       'Hola! Quiero activar la prueba gratis de 14 días de FirmaExpress Pro.',
    precio:       'Hola! Quiero contratar el Plan Profesional de FirmaExpress Pro ($14.999 por mes).'
  }
};

var PLANES = [
  {
    nombre: 'Prueba gratis',
    precio: '14 días',
    bajada: 'Para probarlo con tus propios documentos antes de decidir.',
    items: [
      'Subís tus PDFs y mandás links de firma',
      'Firma con el dedo desde cualquier celular',
      'Constancia con huella SHA-256 y QR',
      'Te ayudamos por WhatsApp a configurarlo'
    ],
    boton: 'Empezar la prueba',
    mensaje: 'prueba',
    destacado: false
  },
  {
    nombre: 'Plan Profesional',
    precio: '$14.999 / mes',
    bajada: 'Documentos ilimitados. Sin permanencia: lo das de baja cuando quieras.',
    items: [
      'Documentos y firmas ilimitados',
      'Hasta 5 firmantes por documento',
      'Página pública de verificación',
      'Aviso al instante cuando firman',
      'QR de mostrador y plantillas',
      'Tu logo y tus colores',
      'PDFs de hasta 10 MB'
    ],
    boton: 'Quiero el Plan Profesional',
    mensaje: 'precio',
    destacado: true
  }
];

/* ───────────────────────────────────────────── */
(function () {
  'use strict';
  var reduce = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  var root = document.documentElement;

  function wa(key) {
    var txt = CONTACTO.mensajes[key] || CONTACTO.mensajes.general;
    return 'https://wa.me/' + CONTACTO.whatsapp + '?text=' + encodeURIComponent(txt);
  }

  // Links de WhatsApp desde la constante
  document.querySelectorAll('.js-wa').forEach(function (a) { a.href = wa(a.getAttribute('data-msg')); });

  // Planes
  var grid = document.getElementById('planesGrid');
  if (grid) {
    grid.innerHTML = PLANES.map(function (p) {
      return '<article class="plan reveal' + (p.destacado ? ' plan--pro' : '') + '">' +
        '<h3>' + p.nombre + '</h3>' +
        '<p class="plan__precio">' + p.precio + '</p>' +
        '<p class="plan__bajada">' + p.bajada + '</p>' +
        '<ul>' + p.items.map(function (i) { return '<li>' + i + '</li>'; }).join('') + '</ul>' +
        '<a class="btn ' + (p.destacado ? 'btn--ink' : 'btn--line') + '" href="' + wa(p.mensaje) + '" target="_blank" rel="noopener">' + p.boton + '</a>' +
        '</article>';
    }).join('');
  }

  // Header que se compacta
  var top = document.getElementById('top');
  var compact = false;
  function onScroll() {
    var c = window.scrollY > 24;
    if (c !== compact) { compact = c; top.classList.toggle('is-compact', c); }
  }
  window.addEventListener('scroll', onScroll, { passive: true });
  onScroll();

  // Hero listo (líneas del título, trazo de firma, sello)
  requestAnimationFrame(function () { requestAnimationFrame(function () { root.classList.add('is-ready'); }); });

  // Contadores
  function countUp(el) {
    var to = parseInt(el.getAttribute('data-to'), 10) || 0;
    if (reduce || to === 0) { el.textContent = to; return; }
    var t0 = null, dur = 700;
    function step(t) {
      if (!t0) t0 = t;
      var k = Math.min(1, (t - t0) / dur);
      var e = 1 - Math.pow(1 - k, 3);
      el.textContent = Math.round(to * e);
      if (k < 1) requestAnimationFrame(step);
    }
    el.textContent = '0';
    requestAnimationFrame(step);
  }

  // Revelado al scroll (solo la primera vez, escalonado 50 ms por grupo)
  var items = Array.prototype.slice.call(document.querySelectorAll('.reveal'));
  if (reduce || !('IntersectionObserver' in window)) {
    items.forEach(function (el) { el.classList.add('in'); });
    document.querySelectorAll('.count').forEach(function (c) { c.textContent = c.getAttribute('data-to'); });
  } else {
    var io = new IntersectionObserver(function (entries) {
      var batch = entries.filter(function (e) { return e.isIntersecting; });
      batch.forEach(function (e, i) {
        var el = e.target;
        el.style.transitionDelay = Math.min(i, 6) * 50 + 'ms';
        el.classList.add('in');
        el.querySelectorAll('.count').forEach(countUp);
        io.unobserve(el);
      });
    }, { rootMargin: '0px 0px -8% 0px', threshold: 0.12 });
    items.forEach(function (el) { io.observe(el); });
  }

  // Video demo del hero: autoplay mudo en loop; pausa fuera de pantalla;
  // sin autoplay si reduce motion o ahorro de datos. Botón de voz: al activar
  // reinicia desde el principio con sonido.
  var v = document.getElementById('heroVideo');
  var play = document.querySelector('.phone__play');
  var voz = document.getElementById('vozBtn');
  if (v) {
    var saveData = navigator.connection && navigator.connection.saveData;
    var manual = reduce || saveData;
    var visible = true;
    function tryPlay() { var p = v.play(); if (p && p.catch) p.catch(function () { play.hidden = false; }); }
    function syncVoz() {
      if (!voz) return;
      var on = !v.muted;
      voz.setAttribute('aria-pressed', on ? 'true' : 'false');
      voz.querySelector('.voz__ico').textContent = on ? '\uD83D\uDD07' : '\uD83D\uDD0A';
      voz.querySelector('.voz__txt').textContent = on ? 'Silenciar' : 'Activar voz';
    }
    if (manual) { v.removeAttribute('autoplay'); v.pause(); play.hidden = false; }
    play.addEventListener('click', function () { manual = false; play.hidden = true; tryPlay(); });
    if (voz) {
      voz.addEventListener('click', function () {
        if (v.muted) {
          v.muted = false; manual = false; play.hidden = true;
          try { v.currentTime = 0; } catch (e) {}
          tryPlay();
        } else {
          v.muted = true;
        }
        syncVoz();
      });
      v.addEventListener('volumechange', syncVoz);
      syncVoz();
    }
    if ('IntersectionObserver' in window) {
      new IntersectionObserver(function (en) {
        en.forEach(function (e) {
          visible = e.isIntersecting;
          if (manual) return;
          if (visible) tryPlay(); else v.pause();
        });
      }, { threshold: 0.2 }).observe(v);
    }
  }
})();
