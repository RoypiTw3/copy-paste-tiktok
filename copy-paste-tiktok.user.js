// ==UserScript==
// @name         Copy Paste TikTok
// @namespace    copy-paste-tiktok
// @version      1.0.0
// @description  Copia portadas de videos, fotos y frames de videos de TikTok en la mejor calidad disponible, listos para pegar en Premiere Pro, Photoshop, etc.
// @icon         data:image/svg+xml;base64,PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIHZpZXdCb3g9IjAgMCA2NCA2NCI+PHJlY3Qgd2lkdGg9IjY0IiBoZWlnaHQ9IjY0IiByeD0iMTUiIGZpbGw9IiMwMTAxMDEiLz48ZyBmb250LWZhbWlseT0iQXJpYWwgQmxhY2ssQXJpYWwsSGVsdmV0aWNhLHNhbnMtc2VyaWYiIGZvbnQtd2VpZ2h0PSI5MDAiIGZvbnQtc2l6ZT0iNDIiIHRleHQtYW5jaG9yPSJtaWRkbGUiPjx0ZXh0IHg9IjI5LjUiIHk9IjQ1IiBmaWxsPSIjMjVGNEVFIj5SPC90ZXh0Pjx0ZXh0IHg9IjM0LjUiIHk9IjQ5IiBmaWxsPSIjRkUyQzU1Ij5SPC90ZXh0Pjx0ZXh0IHg9IjMyIiB5PSI0NyIgZmlsbD0iI2ZmZiI+UjwvdGV4dD48L2c+PC9zdmc+Cg==
// @match        https://www.tiktok.com/*
// @grant        none
// @sandbox      raw
// @homepageURL  https://github.com/RoypiTw3/copy-paste-tiktok
// @updateURL    https://raw.githubusercontent.com/RoypiTw3/copy-paste-tiktok/main/copy-paste-tiktok.user.js
// @downloadURL  https://raw.githubusercontent.com/RoypiTw3/copy-paste-tiktok/main/copy-paste-tiktok.user.js
// @noframes
// @run-at       document-idle
// ==/UserScript==

(function () {
  'use strict';
  if (window.__copyPasteTT) return; // ya está cargado
  window.__copyPasteTT = true;

  // ================= Ajustes fáciles de cambiar =================
  // Altura de los botones dentro del video o la foto: 0 = arriba, 0.5 = mitad, 1 = abajo
  const ALTURA_BOTONES = 0.14;
  // Tamaño mínimo (en píxeles) para que una imagen o video cuente
  const TAMANO_MINIMO = 150;
  // Cada cuántos milisegundos, como máximo, se revisa qué hay bajo el mouse
  const PAUSA_ENTRE_REVISIONES = 70;
  // Tiempo que el mouse debe quedarse quieto sobre una foto para prepararla
  const ESPERA_PRECARGA = 180;
  // Cuántas imágenes ya preparadas se guardan en memoria
  const MAX_CACHE = 5;
  // ===============================================================

  const TEXTOS = {
    imagen: '📋 Copiar imagen',
    portada: '📋 Copiar portada',
    frame: '🎞️ Copiar frame',
  };

  // ---------- Interfaz ----------
  const estilo = document.createElement('style');
  estilo.textContent = `
    .cptt-caja {
      position: absolute !important; z-index: 2147483647 !important;
      display: flex !important; gap: 8px; margin: 0; padding: 0;
      transform: translate(-50%, -50%); pointer-events: none;
    }
    .cptt-caja button {
      all: unset; pointer-events: auto; cursor: pointer; white-space: nowrap;
      padding: 8px 13px; border-radius: 999px; line-height: 16px;
      background: rgba(20,20,20,.82); color: #fff;
      border: 1px solid rgba(255,255,255,.22);
      font: 600 13px/16px -apple-system, BlinkMacSystemFont, sans-serif;
      box-shadow: 0 2px 10px rgba(0,0,0,.45);
    }
    .cptt-caja button:hover { background: #fe2c55; border-color: #fe2c55; }
    #cptt-aviso {
      position: fixed; z-index: 2147483647; left: 50%; bottom: 40px;
      transform: translateX(-50%); padding: 10px 16px; border-radius: 8px;
      background: #262626; color: #fff; display: none;
      font: 500 14px -apple-system, BlinkMacSystemFont, sans-serif;
      box-shadow: 0 2px 12px rgba(0,0,0,.5);
    }
  `;

  const caja = document.createElement('div');
  caja.className = 'cptt-caja';

  const aviso = document.createElement('div');
  aviso.id = 'cptt-aviso';

  // TikTok cambia la página al navegar; si quita los estilos, se vuelven a poner
  function asegurarEstilos() {
    if (!estilo.isConnected) document.head.appendChild(estilo);
    if (!aviso.isConnected) document.body.appendChild(aviso);
  }
  asegurarEstilos();

  let temporizadorAviso;
  function mostrarAviso(texto, ms = 2200) {
    asegurarEstilos();
    aviso.textContent = texto;
    aviso.style.display = 'block';
    clearTimeout(temporizadorAviso);
    temporizadorAviso = setTimeout(() => (aviso.style.display = 'none'), ms);
  }

  // ---------- Qué hay bajo el mouse ----------
  // TikTok pone capas transparentes encima de los videos y las fotos, así que
  // se revisan todos los elementos que hay en el punto del mouse.
  function tamanoSuficiente(el) {
    const r = el.getBoundingClientRect();
    return r.width >= TAMANO_MINIMO && r.height >= TAMANO_MINIMO;
  }

  function esFoto(el) {
    if (el.tagName !== 'IMG') return false;
    const src = el.currentSrc || el.src || '';
    if (!/tiktokcdn|ibyteimg|byteimg|muscdn/.test(src)) return false;
    if (!tamanoSuficiente(el)) return false;
    // El fondo borroso que TikTok pone detrás de los videos no cuenta
    if (/blur/.test(getComputedStyle(el).filter) || /blur/.test(getComputedStyle(el.parentElement).filter)) return false;
    return true;
  }

  // Si hay una ventana encima de la página (un video o una foto abiertos),
  // devuelve esa capa para no mostrar botones en lo que queda detrás.
  function capaEncima(arriba) {
    const anchoMin = window.innerWidth * 0.6, altoMin = window.innerHeight * 0.6;
    let capa = null;
    for (let n = arriba; n && n !== document.body; n = n.parentElement) {
      if (getComputedStyle(n).position !== 'fixed') continue;
      const r = n.getBoundingClientRect();
      if (r.width >= anchoMin && r.height >= altoMin) capa = n; // la más externa
    }
    return capa;
  }

  // Recuadro donde de verdad hay imagen. Si el video o la foto se ajustan
  // sin recortarse (con franjas a los lados), se descuentan las franjas.
  function rectContenido(el) {
    const r = el.getBoundingClientRect();
    const ancho = el.videoWidth || el.naturalWidth, alto = el.videoHeight || el.naturalHeight;
    if (ancho && alto && getComputedStyle(el).objectFit === 'contain') {
      const escala = Math.min(r.width / ancho, r.height / alto);
      const w = ancho * escala, h = alto * escala;
      const left = r.left + (r.width - w) / 2, top = r.top + (r.height - h) / 2;
      return { left, top, right: left + w, bottom: top + h, width: w, height: h };
    }
    return r;
  }

  function contiene(el, x, y) {
    const r = rectContenido(el);
    return x >= r.left && x <= r.right && y >= r.top && y <= r.bottom;
  }

  function objetivoVideo(v) {
    const pausado = v.paused && v.readyState >= 2;
    return { el: v, acciones: pausado ? ['frame', 'portada'] : ['portada'] };
  }

  // Devuelve { el, acciones: [...] } o null
  function objetivoEnPunto(x, y) {
    const pila = document.elementsFromPoint(x, y).filter((e) => !caja.contains(e));
    if (!pila.length) return null;
    const capa = capaEncima(pila[0]);

    // TikTok desactiva el mouse sobre sus videos, así que no aparecen entre
    // los elementos del punto. Se buscan aparte (en la página hay pocos).
    for (const v of document.getElementsByTagName('video')) {
      if (!tamanoSuficiente(v) || (capa && !capa.contains(v)) || !contiene(v, x, y)) continue;
      return objetivoVideo(v);
    }

    for (const el of pila) {
      if (!esFoto(el) || !contiene(el, x, y)) continue;
      if (capa && !capa.contains(el)) return null; // está detrás de la ventana abierta
      // Miniatura de un video en una cuadrícula (perfil, búsqueda, explorar)
      if (el.closest('a[href*="/video/"]')) return { el, acciones: ['portada'] };
      return { el, acciones: ['imagen'] };
    }
    return null;
  }

  // ---------- Dónde van los botones ----------
  // Los botones se meten dentro del mismo recuadro del video o la foto. Así se
  // mueven pegados a él al hacer scroll y no se corren al deslizar un carrusel.
  function contenedorDe(el) {
    const r = el.getBoundingClientRect();
    let elegido = null;
    for (let n = el.parentElement; n && n !== document.body; n = n.parentElement) {
      const p = n.getBoundingClientRect();
      // Se saltan las envolturas sin tamaño (TikTok mete la foto en una de alto cero)
      if (p.width < r.width * 0.5 || p.height < r.height * 0.5) continue;
      if (p.width > r.width * 1.5 || p.height > r.height * 1.5) break;
      if (!elegido) elegido = n;
      const cs = getComputedStyle(n);
      if (cs.overflowX !== 'visible' || cs.overflowY !== 'visible') elegido = n;
    }
    return elegido || el.parentElement;
  }

  // Parte del video o la foto donde de verdad hay imagen (sin franjas negras),
  // medida desde el borde de arriba del contenedor
  function zonaConImagen(el, contenedor) {
    const c = contenedor.getBoundingClientRect();
    const r = rectContenido(el);
    const arriba = Math.max(r.top, c.top), abajo = Math.min(r.bottom, c.bottom);
    const izq = Math.max(r.left, c.left), der = Math.min(r.right, c.right);
    return { arriba: arriba - c.top, alto: Math.max(abajo - arriba, 0), centro: (izq + der) / 2 - c.left };
  }

  // ---------- Mostrar los botones ----------
  let objetivoActual = null;
  let contenedorActual = null;
  let accionesPintadas = '';
  let mouseX = -1, mouseY = -1;
  let temporizadorRevision = null, ultimaRevision = 0;
  let temporizadorEsconder = null;
  let temporizadorPrecarga = null, elPrecarga = null;

  function pintarBotones(acciones) {
    const clave = acciones.join(',');
    if (clave === accionesPintadas) return;
    accionesPintadas = clave;
    caja.textContent = '';
    for (const accion of acciones) {
      const b = document.createElement('button');
      b.type = 'button';
      b.dataset.accion = accion;
      b.textContent = TEXTOS[accion];
      caja.appendChild(b);
    }
  }

  function ubicar(el) {
    const contenedor = contenedorDe(el);
    if (contenedor !== contenedorActual || caja.parentElement !== contenedor) {
      if (getComputedStyle(contenedor).position === 'static') contenedor.style.position = 'relative';
      contenedor.appendChild(caja);
      contenedorActual = contenedor;
    }
    const zona = zonaConImagen(el, contenedor);
    caja.style.left = Math.round(zona.centro) + 'px';
    caja.style.top = Math.round(zona.arriba + Math.max(zona.alto * ALTURA_BOTONES, 22)) + 'px';
  }

  function esconderYa() {
    clearTimeout(temporizadorEsconder); temporizadorEsconder = null;
    clearTimeout(temporizadorPrecarga); elPrecarga = null;
    if (caja.isConnected) caja.remove();
    objetivoActual = null; contenedorActual = null;
  }

  // Se espera un momento antes de esconder: mientras un carrusel se desliza
  // hay instantes sin foto bajo el mouse y los botones parpadearían.
  function esconderPronto() {
    if (!temporizadorEsconder && objetivoActual) temporizadorEsconder = setTimeout(esconderYa, 160);
  }

  function actualizar() {
    if (copiando) return;
    if (mouseX < 0) return esconderYa();

    const obj = objetivoEnPunto(mouseX, mouseY);
    if (!obj) {
      if (caja.contains(document.elementFromPoint(mouseX, mouseY))) return; // el mouse está sobre un botón
      return esconderPronto();
    }
    clearTimeout(temporizadorEsconder); temporizadorEsconder = null;

    asegurarEstilos();
    const cambio = !objetivoActual || obj.el !== objetivoActual.el || !caja.isConnected;
    const accionesCambiaron = obj.acciones.join(',') !== accionesPintadas;
    objetivoActual = obj;
    pintarBotones(obj.acciones);
    if (cambio || accionesCambiaron) ubicar(obj.el);

    // La foto se prepara solo si el mouse se queda quieto encima un momento
    if (obj.el !== elPrecarga) {
      clearTimeout(temporizadorPrecarga);
      elPrecarga = obj.el;
      if (obj.acciones[0] === 'imagen') {
        temporizadorPrecarga = setTimeout(() => preparar(obj.el, 'imagen').catch(() => {}), ESPERA_PRECARGA);
      }
    }
  }

  // Limita las revisiones para no cargar a TikTok mientras se mueve el mouse
  function programar() {
    if (temporizadorRevision) return;
    const espera = Math.max(0, PAUSA_ENTRE_REVISIONES - (performance.now() - ultimaRevision));
    temporizadorRevision = setTimeout(() => {
      temporizadorRevision = null;
      ultimaRevision = performance.now();
      actualizar();
    }, espera);
  }

  document.addEventListener('mousemove', (e) => {
    mouseX = e.clientX; mouseY = e.clientY;
    programar();
  }, { passive: true });
  document.addEventListener('mouseleave', () => { mouseX = -1; programar(); });
  window.addEventListener('scroll', programar, { passive: true, capture: true });
  window.addEventListener('resize', () => { if (objetivoActual) ubicar(objetivoActual.el); }, { passive: true });
  // Al pausar o reproducir un video cambian los botones (aparece "Copiar frame")
  document.addEventListener('pause', programar, true);
  document.addEventListener('play', programar, true);
  document.addEventListener('click', () => setTimeout(programar, 350), true);

  // ---------- Descargar y convertir a PNG ----------
  async function descargar(url) {
    const r = await fetch(url, { credentials: 'omit' });
    if (!r.ok) throw new Error('TikTok respondió ' + r.status);
    return r.blob();
  }

  // El portapapeles del navegador solo acepta imágenes en PNG.
  async function aPng(fuente, ancho, alto) {
    if (typeof OffscreenCanvas === 'function') {
      const c = new OffscreenCanvas(ancho, alto);
      c.getContext('2d').drawImage(fuente, 0, 0, ancho, alto);
      return c.convertToBlob({ type: 'image/png' });
    }
    const c = document.createElement('canvas');
    c.width = ancho; c.height = alto;
    c.getContext('2d').drawImage(fuente, 0, 0, ancho, alto);
    return new Promise((ok, mal) => c.toBlob((b) => (b ? ok(b) : mal(new Error('No se pudo crear el PNG'))), 'image/png'));
  }

  async function bitmapDesdeUrl(url) {
    return createImageBitmap(await descargar(url));
  }

  async function pngDeBitmap(bm, url) {
    try {
      const png = await aPng(bm, bm.width, bm.height);
      return { png, ancho: bm.width, alto: bm.height, url };
    } finally {
      bm.close();
    }
  }

  // Prueba varias direcciones en orden y usa la primera que funcione
  async function primeraQueFuncione(urls) {
    let ultimoError = new Error('No hay imagen');
    for (const url of urls) {
      try { return await pngDeBitmap(await bitmapDesdeUrl(url), url); } catch (e) { ultimoError = e; }
    }
    throw ultimoError;
  }

  // Descarga varias direcciones a la vez y se queda con la imagen más grande
  async function laMasGrande(urls) {
    const bitmaps = await Promise.all(urls.map((u) => bitmapDesdeUrl(u).then((bm) => ({ bm, u })).catch(() => null)));
    const validos = bitmaps.filter(Boolean);
    if (!validos.length) throw new Error('No se pudo descargar la portada');
    validos.sort((a, b) => b.bm.width * b.bm.height - a.bm.width * a.bm.height);
    validos.slice(1).forEach((v) => v.bm.close());
    return pngDeBitmap(validos[0].bm, validos[0].u);
  }

  // ---------- Datos de la publicación ----------
  // Número de la publicación a la que pertenece un video o una foto
  function idDe(el) {
    const conAtributo = el.closest('[data-player-item-id]');
    if (conAtributo) return conAtributo.getAttribute('data-player-item-id');
    const envoltura = el.closest('[id^="xgwrapper-"]');
    if (envoltura) { const m = envoltura.id.match(/(\d{15,})$/); if (m) return m[1]; }
    const link = el.closest('a[href*="/video/"], a[href*="/photo/"]');
    if (link) { const m = link.getAttribute('href').match(/\/(?:video|photo)\/(\d+)/); if (m) return m[1]; }
    const m = location.pathname.match(/\/(?:video|photo)\/(\d+)/);
    return m ? m[1] : null;
  }

  // TikTok guarda los datos de cada publicación dentro de la página (en React).
  // Se buscan subiendo desde el video o la foto hasta encontrar la que tiene ese número.
  function buscarEn(obj, id, visto, prof) {
    if (!obj || typeof obj !== 'object' || prof > 7 || visto.has(obj)) return null;
    visto.add(obj);
    if (obj.id === id && (obj.video || obj.imagePost)) return obj;
    for (const k in obj) {
      if (k === '_owner' || k === 'return' || k === 'child' || k === 'sibling' || k === 'stateNode') continue;
      let r = null;
      try { r = buscarEn(obj[k], id, visto, prof + 1); } catch (_) { /* propiedad que no se puede leer */ }
      if (r) return r;
    }
    return null;
  }

  function datosDe(el, id) {
    const visto = new WeakSet();
    let revisados = 0;
    for (let n = el; n && n !== document.body && revisados < 12; n = n.parentElement) {
      const clave = Object.keys(n).find((k) => k.startsWith('__reactFiber'));
      if (!clave) continue;
      revisados++;
      let f = n[clave];
      for (let d = 0; f && d < 6; d++, f = f.return) {
        const r = buscarEn(f.memoizedProps, id, visto, 0) || buscarEn(f.memoizedState, id, visto, 0);
        if (r) return r;
      }
    }
    // Página de un video abierta directamente: los datos vienen en un script
    try {
      const s = document.getElementById('__UNIVERSAL_DATA_FOR_REHYDRATION__');
      const item = s && JSON.parse(s.textContent).__DEFAULT_SCOPE__?.['webapp.video-detail']?.itemInfo?.itemStruct;
      if (item && item.id === id) return item;
    } catch (_) { /* sin datos */ }
    return null;
  }

  function urlsDePortada(item) {
    const v = item.video || {};
    const urls = [];
    const agregar = (u) => { if (typeof u === 'string' && u.startsWith('http') && !urls.includes(u)) urls.push(u); };
    agregar(v.cover); agregar(v.originCover);
    if (v.zoomCover && typeof v.zoomCover === 'object') {
      const tamanos = Object.keys(v.zoomCover).sort((a, b) => Number(b) - Number(a));
      agregar(v.zoomCover[tamanos[0]]);
    }
    return urls;
  }

  async function portadaDe(el) {
    const id = idDe(el);
    if (!id) throw new Error('No encontré de qué video es');
    const item = datosDe(el, id);
    const urls = item ? urlsDePortada(item) : [];
    // Si no hay datos, en una cuadrícula la miniatura misma sirve de portada
    if (!urls.length && el.tagName === 'IMG') urls.push(el.currentSrc || el.src);
    if (!urls.length) throw new Error('No encontré la portada de este video');
    return laMasGrande(urls);
  }

  // Foto: la que se ve en pantalla ya viene completa. Si el navegador no
  // puede abrirla, se prueban las otras direcciones que TikTok guarda.
  async function fotoDe(img) {
    const urls = [img.currentSrc || img.src];
    const id = idDe(img);
    const item = id && datosDe(img, id);
    if (item?.imagePost?.images) {
      const nombre = urls[0].split('?')[0].split('/').pop();
      const foto = item.imagePost.images.find((f) =>
        f.imageURL?.urlList?.some((u) => u.split('?')[0].split('/').pop() === nombre));
      foto?.imageURL?.urlList?.forEach((u) => { if (!urls.includes(u)) urls.push(u); });
    }
    return primeraQueFuncione(urls);
  }

  async function frameDeVideo(video) {
    const ancho = video.videoWidth, alto = video.videoHeight;
    if (!ancho || !alto) throw new Error('El video todavía no ha cargado');
    const png = await aPng(video, ancho, alto);
    return { png, ancho, alto, url: null };
  }

  // ---------- Imágenes ya preparadas ----------
  const cache = new Map();

  function claveYTarea(el, accion) {
    if (accion === 'imagen') return ['img:' + (el.currentSrc || el.src), () => fotoDe(el)];
    if (accion === 'portada') return ['portada:' + idDe(el), () => portadaDe(el)];
    return [null, () => frameDeVideo(el)]; // el frame cambia, no se guarda
  }

  function preparar(el, accion) {
    const [clave, tarea] = claveYTarea(el, accion);
    if (!clave) return tarea();
    if (cache.has(clave)) return cache.get(clave);
    const promesa = tarea();
    promesa.catch(() => cache.delete(clave)); // si falla, se reintenta la próxima vez
    cache.set(clave, promesa);
    if (cache.size > MAX_CACHE) cache.delete(cache.keys().next().value);
    return promesa;
  }

  // La portada se prepara cuando el mouse llega a su botón
  caja.addEventListener('pointerover', (e) => {
    const b = e.target.closest('button[data-accion="portada"]');
    if (b && objetivoActual && !copiando) preparar(objetivoActual.el, 'portada').catch(() => {});
  });

  // ---------- Copiar ----------
  let copiando = false;

  async function copiar(el, accion) {
    if (copiando || !el) return;
    copiando = true;
    const boton = caja.querySelector(`button[data-accion="${accion}"]`);
    if (boton) boton.textContent = '⏳ Copiando…';
    let resultado = null;
    try {
      const promesa = preparar(el, accion);
      // La promesa va directo al portapapeles para que el navegador no pierda
      // el permiso que da el clic mientras termina de prepararse la imagen.
      await navigator.clipboard.write([
        new ClipboardItem({ 'image/png': promesa.then((r) => { resultado = r; return r.png; }) }),
      ]);
      const nombre = { imagen: 'Imagen copiada', portada: 'Portada copiada', frame: 'Frame copiado' }[accion];
      mostrarAviso(`✅ ${nombre} (${resultado.ancho}×${resultado.alto})`);
    } catch (err) {
      console.error('[Copy Paste TikTok]', err);
      const url = resultado?.url || (accion === 'imagen' ? (el.currentSrc || el.src) : null);
      if (url) {
        mostrarAviso('❌ No se pudo copiar. Te abro la imagen en otra pestaña.', 4000);
        window.open(url, '_blank');
      } else {
        mostrarAviso('❌ No se pudo copiar: ' + err.message, 4000);
      }
    } finally {
      if (boton) boton.textContent = TEXTOS[accion];
      copiando = false;
      programar();
    }
  }

  // Los botones viven dentro del video, así que se frenan todos los eventos
  // del mouse: si no, TikTok pausaría el video o abriría la publicación.
  for (const tipo of ['pointerdown', 'pointerup', 'mousedown', 'mouseup', 'dblclick', 'touchstart', 'touchend']) {
    caja.addEventListener(tipo, (e) => { e.stopPropagation(); if (tipo !== 'touchstart') e.preventDefault(); }, true);
  }
  caja.addEventListener('click', (e) => {
    e.preventDefault();
    e.stopPropagation();
    const b = e.target.closest('button[data-accion]');
    if (b && objetivoActual) copiar(objetivoActual.el, b.dataset.accion);
  }, true);

  // Atajo: Alt + C (Option + C en Mac) hace lo del primer botón
  document.addEventListener('keydown', (e) => {
    if (!e.altKey || e.code !== 'KeyC' || mouseX < 0) return;
    const obj = objetivoEnPunto(mouseX, mouseY);
    if (!obj) return;
    e.preventDefault();
    copiar(obj.el, obj.acciones[0]);
  }, true);
})();
