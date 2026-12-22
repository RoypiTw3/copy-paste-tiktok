// ==UserScript==
// @name         Copy Paste TikTok
// @namespace    copy-paste-tiktok
// @version      1.1.0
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
  const PAUSA_ENTRE_REVISIONES = 100;
  // Cuánto se espera después de que la página deja de moverse para volver a mostrar los botones
  const ESPERA_TRAS_MOVER = 180;
  // Tiempo que el mouse debe quedarse quieto sobre una foto para prepararla
  const ESPERA_PRECARGA = 200;
  // Cuántas imágenes ya preparadas se guardan en memoria
  const MAX_CACHE = 4;
  // ===============================================================

  const TEXTOS = {
    imagen: '📋 Copiar imagen',
    portada: '📋 Copiar portada',
    frame: '🎞️ Copiar frame',
  };

  // ---------- Interfaz ----------
  // Los botones viven sueltos encima de la página. El script no mete nada
  // dentro de los videos ni cambia nada de TikTok, para no estorbarle.
  const estilo = document.createElement('style');
  estilo.textContent = `
    #cptt-caja {
      position: fixed; left: 0; top: 0; z-index: 2147483647;
      display: none; gap: 8px; margin: 0; padding: 0;
      transform: translate(-50%, -50%); pointer-events: none;
    }
    #cptt-caja button {
      all: unset; pointer-events: auto; cursor: pointer; white-space: nowrap;
      padding: 8px 13px; border-radius: 999px;
      background: rgba(20,20,20,.82); color: #fff;
      border: 1px solid rgba(255,255,255,.22);
      font: 600 13px/16px -apple-system, BlinkMacSystemFont, sans-serif;
      box-shadow: 0 2px 10px rgba(0,0,0,.45);
    }
    #cptt-caja button:hover { background: #fe2c55; border-color: #fe2c55; }
    #cptt-aviso {
      position: fixed; z-index: 2147483647; left: 50%; bottom: 40px;
      transform: translateX(-50%); padding: 10px 16px; border-radius: 8px;
      background: #262626; color: #fff; display: none;
      font: 500 14px -apple-system, BlinkMacSystemFont, sans-serif;
      box-shadow: 0 2px 12px rgba(0,0,0,.5);
    }
  `;

  const caja = document.createElement('div');
  caja.id = 'cptt-caja';
  const aviso = document.createElement('div');
  aviso.id = 'cptt-aviso';

  // TikTok cambia la página al navegar; si quita algo, se vuelve a poner
  function asegurar() {
    if (!estilo.isConnected) document.head.appendChild(estilo);
    if (!caja.isConnected) document.body.appendChild(caja);
    if (!aviso.isConnected) document.body.appendChild(aviso);
  }
  asegurar();

  let temporizadorAviso;
  function mostrarAviso(texto, ms = 2200) {
    asegurar();
    aviso.textContent = texto;
    aviso.style.display = 'block';
    clearTimeout(temporizadorAviso);
    temporizadorAviso = setTimeout(() => (aviso.style.display = 'none'), ms);
  }

  // ---------- Qué hay bajo el mouse ----------
  // Datos que no cambian se calculan una sola vez por elemento
  const ajusteDe = new WeakMap();   // cómo se ajusta la imagen dentro de su recuadro
  const esFondo = new WeakMap();    // si una imagen es el fondo borroso de un video
  const capaDe = new WeakMap();     // ventana abierta a la que pertenece un elemento
  const marcoDe = new WeakMap();    // marco fijo dentro del que se mueve una foto o un video

  // Recuadro donde de verdad hay imagen. Si el video o la foto se ajustan
  // sin recortarse (con franjas negras), se descuentan las franjas.
  function rectContenido(el) {
    const r = el.getBoundingClientRect();
    const ancho = el.videoWidth || el.naturalWidth, alto = el.videoHeight || el.naturalHeight;
    if (!ancho || !alto) return r;
    let ajuste = ajusteDe.get(el);
    if (!ajuste) { ajuste = getComputedStyle(el).objectFit; ajusteDe.set(el, ajuste); }
    if (ajuste !== 'contain') return r;
    const escala = Math.min(r.width / ancho, r.height / alto);
    const w = ancho * escala, h = alto * escala;
    const left = r.left + (r.width - w) / 2, top = r.top + (r.height - h) / 2;
    return { left, top, right: left + w, bottom: top + h, width: w, height: h };
  }

  // En un carrusel las fotos se deslizan (a veces solas) dentro de un marco
  // que no se mueve. Los botones se centran en ese marco para quedarse quietos.
  function marcoFijo(el) {
    const guardado = marcoDe.get(el);
    if (guardado !== undefined && (guardado === null || guardado.isConnected)) return guardado;
    const r = el.getBoundingClientRect();
    let marco = null;
    for (let n = el.parentElement; n && n !== document.body; n = n.parentElement) {
      const p = n.getBoundingClientRect();
      if (p.width < r.width * 0.5 || p.height < r.height * 0.5) continue; // envoltura sin tamaño
      if (p.width > r.width * 1.5 || p.height > r.height * 1.5) break;    // ya es más grande que la foto
      const cs = getComputedStyle(n);
      if (cs.overflowX !== 'visible' || cs.overflowY !== 'visible') marco = n; // gana el más externo
    }
    marcoDe.set(el, marco);
    return marco;
  }

  function sirve(r, x, y) {
    return r.width >= TAMANO_MINIMO && r.height >= TAMANO_MINIMO &&
      x >= r.left && x <= r.right && y >= r.top && y <= r.bottom;
  }

  function esFoto(img) {
    const src = img.currentSrc || img.src || '';
    if (!/tiktokcdn|ibyteimg|byteimg|muscdn/.test(src)) return false;
    let fondo = esFondo.get(img);
    if (fondo === undefined) {
      // El fondo borroso que TikTok pone detrás de los videos no cuenta
      fondo = /blur/.test(getComputedStyle(img).filter) ||
        (!!img.parentElement && /blur/.test(getComputedStyle(img.parentElement).filter));
      esFondo.set(img, fondo);
    }
    return !fondo;
  }

  // Si hay una ventana encima de la página (un video o una foto abiertos),
  // devuelve esa capa para no mostrar botones en lo que queda detrás.
  function capaEncima(arriba) {
    const guardada = capaDe.get(arriba);
    if (guardada !== undefined && (guardada === null || guardada.isConnected)) return guardada;
    const anchoMin = window.innerWidth * 0.6, altoMin = window.innerHeight * 0.6;
    let capa = null;
    for (let n = arriba; n && n !== document.body; n = n.parentElement) {
      if (getComputedStyle(n).position !== 'fixed') continue;
      const r = n.getBoundingClientRect();
      if (r.width >= anchoMin && r.height >= altoMin) capa = n; // la más externa
    }
    capaDe.set(arriba, capa);
    return capa;
  }

  const videos = document.getElementsByTagName('video'); // lista viva, son pocos

  // Devuelve { el, acciones: [...], rect } o null
  function objetivoEnPunto(x, y) {
    const pila = document.elementsFromPoint(x, y);
    const arriba = pila.find((e) => !caja.contains(e));
    if (!arriba) return null;
    const capa = capaEncima(arriba);

    // TikTok desactiva el mouse sobre sus videos, así que no aparecen entre
    // los elementos del punto. Se revisan aparte.
    for (const v of videos) {
      const rect = rectContenido(v);
      if (!sirve(rect, x, y) || (capa && !capa.contains(v))) continue;
      const pausado = v.paused && v.readyState >= 2;
      return { el: v, acciones: pausado ? ['frame', 'portada'] : ['portada'], rect };
    }

    for (const el of pila) {
      if (el.tagName !== 'IMG' || !esFoto(el)) continue;
      const rect = rectContenido(el);
      if (!sirve(rect, x, y)) continue;
      if (capa && !capa.contains(el)) return null; // está detrás de la ventana abierta
      // Miniatura de un video en una cuadrícula (perfil, búsqueda, explorar)
      const acciones = el.closest('a[href*="/video/"]') ? ['portada'] : ['imagen'];
      return { el, acciones, rect };
    }
    return null;
  }

  // ---------- Mostrar los botones ----------
  let objetivoActual = null;
  let accionesPintadas = '';
  let visible = false;
  let mouseX = -1, mouseY = -1;
  let moviendo = false, temporizadorMover = null;
  let temporizadorRevision = null, ultimaRevision = 0;
  let temporizadorPrecarga = null, elPrecarga = null;
  let temporizadorRepaso = null;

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

  function ocultar() {
    clearTimeout(temporizadorPrecarga); elPrecarga = null;
    if (visible) { caja.style.display = 'none'; visible = false; }
    objetivoActual = null;
  }

  function actualizar() {
    if (copiando || moviendo || document.hidden) return;
    if (mouseX < 0) return ocultar();

    const obj = objetivoEnPunto(mouseX, mouseY);
    if (!obj) return ocultar();

    // Posición: centrado en la parte visible, cerca del borde de arriba
    const r = obj.rect;
    const marco = marcoFijo(obj.el);
    const m = marco ? marco.getBoundingClientRect() : r;
    const izq = Math.max(m.left, 0), der = Math.min(m.right, window.innerWidth);
    const arriba = Math.max(r.top, m.top, 0), abajo = Math.min(r.bottom, m.bottom, window.innerHeight);
    const y = arriba + Math.max(r.height * ALTURA_BOTONES, 22);
    if (y > abajo - 20) return ocultar();

    const cambio = !objetivoActual || objetivoActual.el !== obj.el;
    objetivoActual = obj;
    asegurar();
    pintarBotones(obj.acciones);
    caja.style.left = Math.round((izq + der) / 2) + 'px';
    caja.style.top = Math.round(y) + 'px';
    if (!visible) { caja.style.display = 'flex'; visible = true; }

    if (cambio) {
      // Un repaso corto después, por si la foto todavía se estaba deslizando
      clearTimeout(temporizadorRepaso);
      temporizadorRepaso = setTimeout(programar, 320);
    }

    // La foto se prepara solo si el mouse se queda quieto encima un momento
    if (obj.el !== elPrecarga) {
      clearTimeout(temporizadorPrecarga);
      elPrecarga = obj.el;
      if (obj.acciones[0] === 'imagen') {
        const el = obj.el;
        temporizadorPrecarga = setTimeout(() => preparar(el, 'imagen').catch(() => {}), ESPERA_PRECARGA);
      }
    }
  }

  // Limita las revisiones para no cargar a TikTok mientras se mueve el mouse
  function programar() {
    if (temporizadorRevision || moviendo) return;
    const espera = Math.max(0, PAUSA_ENTRE_REVISIONES - (performance.now() - ultimaRevision));
    temporizadorRevision = setTimeout(() => {
      temporizadorRevision = null;
      ultimaRevision = performance.now();
      actualizar();
    }, espera);
  }

  // Mientras la página se mueve (scroll o cambio de video) el script no hace
  // ningún cálculo: esconde los botones y espera a que todo quede quieto.
  function alMover() {
    if (!moviendo) { moviendo = true; ocultar(); }
    clearTimeout(temporizadorMover);
    temporizadorMover = setTimeout(() => { moviendo = false; programar(); }, ESPERA_TRAS_MOVER);
  }

  document.addEventListener('mousemove', (e) => {
    mouseX = e.clientX; mouseY = e.clientY;
    programar();
  }, { passive: true });
  document.addEventListener('mouseleave', () => { mouseX = -1; programar(); });
  window.addEventListener('scroll', alMover, { passive: true, capture: true });
  window.addEventListener('wheel', (e) => {
    if (Math.abs(e.deltaX) + Math.abs(e.deltaY) > 4) alMover();
  }, { passive: true, capture: true });
  window.addEventListener('resize', alMover, { passive: true });
  // Al pausar o reproducir un video cambian los botones (aparece "Copiar frame")
  document.addEventListener('pause', programar, true);
  document.addEventListener('play', programar, true);
  // Un clic o una tecla pueden cambiar de foto o de video
  document.addEventListener('click', (e) => { if (!caja.contains(e.target)) setTimeout(programar, 350); }, true);
  document.addEventListener('keyup', () => setTimeout(programar, 350), true);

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

  // Descarga varias direcciones a la vez y se queda con la imagen más grande
  async function laMasGrande(urls) {
    const bitmaps = await Promise.all(urls.map((u) => bitmapDesdeUrl(u).then((bm) => ({ bm, u })).catch(() => null)));
    const validos = bitmaps.filter(Boolean);
    if (!validos.length) throw new Error('No se pudo descargar la imagen');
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

  // TikTok guarda los datos de cada publicación dentro de la página. Se
  // buscan solo cuando se va a copiar una portada, con tres seguros para que
  // la búsqueda nunca trabe la página: solo se miran objetos de datos simples
  // (nunca reproductores ni partes de la página), con un tope de profundidad
  // y un tope de objetos revisados.
  const MAX_OBJETOS = 30000;
  const itemsVistos = new Map();

  function esDatoSimple(o) {
    if (Array.isArray(o)) return true;
    const proto = Object.getPrototypeOf(o);
    return proto === Object.prototype || proto === null;
  }

  function buscarItem(raiz, id, estado) {
    if (!raiz || typeof raiz !== 'object') return null;
    const pendientes = [[raiz, 0]];
    while (pendientes.length && estado.revisados < MAX_OBJETOS) {
      const [obj, prof] = pendientes.pop();
      if (estado.visto.has(obj) || !esDatoSimple(obj)) continue;
      estado.visto.add(obj);
      estado.revisados++;
      if (obj.id === id && (obj.video || obj.imagePost)) return obj;
      if (prof >= 8) continue;
      for (const k of Object.keys(obj)) {
        let v;
        try { v = obj[k]; } catch (_) { continue; }
        if (v && typeof v === 'object') pendientes.push([v, prof + 1]);
      }
    }
    return null;
  }

  function datosDe(el, id) {
    if (itemsVistos.has(id)) return itemsVistos.get(id);
    const estado = { visto: new WeakSet(), revisados: 0 };
    let item = null, nodos = 0;
    for (let n = el; n && n !== document.body && nodos < 12 && !item; n = n.parentElement) {
      const clave = Object.keys(n).find((k) => k.startsWith('__reactFiber'));
      if (!clave) continue;
      nodos++;
      let f = n[clave];
      for (let d = 0; f && d < 6 && !item; d++, f = f.return) {
        item = buscarItem(f.memoizedProps, id, estado) || buscarItem(f.memoizedState, id, estado);
      }
    }
    if (!item) {
      // Página de un video abierta directamente: los datos vienen en un script
      try {
        const s = document.getElementById('__UNIVERSAL_DATA_FOR_REHYDRATION__');
        const dato = s && JSON.parse(s.textContent).__DEFAULT_SCOPE__?.['webapp.video-detail']?.itemInfo?.itemStruct;
        if (dato && dato.id === id) item = dato;
      } catch (_) { /* sin datos */ }
    }
    if (item) {
      itemsVistos.set(id, item);
      if (itemsVistos.size > 30) itemsVistos.delete(itemsVistos.keys().next().value);
    }
    return item;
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

  // Foto: la que se ve en pantalla ya viene completa. Solo si el navegador no
  // puede abrirla se buscan las otras direcciones que TikTok guarda.
  async function fotoDe(img) {
    const url = img.currentSrc || img.src;
    try {
      return await pngDeBitmap(await bitmapDesdeUrl(url), url);
    } catch (errorPrimero) {
      const id = idDe(img);
      const item = id && datosDe(img, id);
      const nombre = url.split('?')[0].split('/').pop();
      const foto = item?.imagePost?.images?.find((f) =>
        f.imageURL?.urlList?.some((u) => u.split('?')[0].split('/').pop() === nombre));
      const otras = (foto?.imageURL?.urlList || []).filter((u) => u !== url);
      if (!otras.length) throw errorPrimero;
      return laMasGrande(otras);
    }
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

  // Se frenan los eventos del mouse sobre los botones para que TikTok no los
  // tome como un clic en la página.
  for (const tipo of ['pointerdown', 'pointerup', 'mousedown', 'mouseup', 'dblclick']) {
    caja.addEventListener(tipo, (e) => { e.stopPropagation(); e.preventDefault(); }, true);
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
