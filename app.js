/* ============================================================
   CORTE · análisis de contenido
   Sin build, sin dependencias. Corre en GitHub Pages.
   ============================================================ */

/* ---------- almacenamiento (con memoria de respaldo) ---------- */
const mem = {};
const store = {
  get(k, def) {
    try { const v = localStorage.getItem(k); return v === null ? def : JSON.parse(v); }
    catch (e) { return k in mem ? mem[k] : def; }
  },
  set(k, v) {
    try { localStorage.setItem(k, JSON.stringify(v)); }
    catch (e) { mem[k] = v; }
  },
  del(k) { try { localStorage.removeItem(k); } catch (e) { delete mem[k]; } }
};

/* ---------- valores por defecto ---------- */
const NICHOS_DEF = [
  'Constructora / proyecto inmobiliario',
  'Cirugía plástica',
  'Odontología',
  'Lanzamiento / evento presencial',
  'Marca personal',
  'Otro'
];

const VENTANAS_DEF = {
  'lun': ['06:30', '12:30', '19:30'],
  'mar': ['06:30', '12:30', '19:30'],
  'mié': ['06:30', '12:30', '20:00'],
  'jue': ['06:30', '12:30', '20:00'],
  'vie': ['07:00', '13:00', '18:30'],
  'sáb': ['09:00', '11:30', '17:00'],
  'dom': ['10:00', '16:00', '19:00']
};

/* pesos del índice de potencial según el objetivo comercial */
const PESOS = {
  alcance:   { gancho: .45, edicion: .25, guion: .20, caption: .10 },
  leads:     { gancho: .30, edicion: .15, guion: .25, caption: .30 },
  autoridad: { gancho: .25, edicion: .25, guion: .35, caption: .15 },
  ventas:    { gancho: .25, edicion: .15, guion: .30, caption: .30 }
};

/* benchmarks para convertir métricas reales en un rendimiento 0-100 */
const BENCH = {
  retencion: 45,      // % de retención media que se considera 10/10
  guardados: 1.5,     // % sobre views
  compartidos: 1.2,   // % sobre views
  comentarios: 0.6,   // % sobre views
  leads: 0.5          // % sobre views
};

const $ = s => document.querySelector(s);
const $$ = s => [...document.querySelectorAll(s)];
const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

/* ---------- estado en curso ---------- */
let FRAMES = [];        // [{t: seg|null, data: base64 jpeg}]
let MEDIA = { tipo: null, nombre: '', dur: 0 };
let ULTIMO = null;      // último análisis renderizado

/* ============================================================
   NAVEGACIÓN
   ============================================================ */
$('#nav').addEventListener('click', e => {
  const b = e.target.closest('button'); if (!b) return;
  ir(b.dataset.v);
});
function ir(v) {
  $$('#nav button').forEach(b => b.classList.toggle('on', b.dataset.v === v));
  $$('.view').forEach(s => s.classList.toggle('on', s.id === 'v-' + v));
  window.scrollTo({ top: 0, behavior: 'instant' });
}

/* ============================================================
   ESTADO / AVISOS
   ============================================================ */
let statusTimer;
function estado(txt, tipo) {
  const el = $('#status');
  clearTimeout(statusTimer);
  $('#statusTxt').textContent = txt;
  el.classList.toggle('err', tipo === 'error');
  el.querySelector('.spin').style.display = tipo === 'cargando' ? '' : 'none';
  el.classList.add('on');
  if (tipo !== 'cargando') statusTimer = setTimeout(() => el.classList.remove('on'), tipo === 'error' ? 7000 : 2600);
}
function ocultarEstado() { $('#status').classList.remove('on'); }

/* ============================================================
   CARGA Y EXTRACCIÓN DE FRAMES
   ============================================================ */
const drop = $('#drop'), fileInput = $('#file');
drop.addEventListener('click', () => fileInput.click());
drop.addEventListener('dragover', e => { e.preventDefault(); drop.classList.add('hot'); });
drop.addEventListener('dragleave', () => drop.classList.remove('hot'));
drop.addEventListener('drop', e => {
  e.preventDefault(); drop.classList.remove('hot');
  if (e.dataTransfer.files.length) manejarArchivos([...e.dataTransfer.files]);
});
fileInput.addEventListener('change', e => {
  if (e.target.files.length) manejarArchivos([...e.target.files]);
});

async function manejarArchivos(files) {
  FRAMES = [];
  const video = files.find(f => f.type.startsWith('video/'));
  try {
    if (video) {
      estado('Leyendo el video…', 'cargando');
      MEDIA = { tipo: 'video', nombre: video.name, dur: 0 };
      FRAMES = await framesDeVideo(video);
    } else {
      const imgs = files.filter(f => f.type.startsWith('image/')).slice(0, 8);
      if (!imgs.length) { estado('Ese archivo no es video ni imagen.', 'error'); return; }
      estado('Leyendo las imágenes…', 'cargando');
      MEDIA = { tipo: imgs.length > 1 ? 'carrusel' : 'imagen', nombre: imgs[0].name, dur: 0 };
      for (let i = 0; i < imgs.length; i++) FRAMES.push({ t: null, idx: i + 1, data: await imagenABase64(imgs[i]) });
    }
    pintarTira();
    estado(FRAMES.length + ' cuadros listos');
  } catch (err) {
    console.error(err);
    estado('No se pudo leer el archivo: ' + err.message, 'error');
  }
}

function imagenABase64(file, max = 900) {
  return new Promise((res, rej) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      const esc2 = Math.min(1, max / Math.max(img.width, img.height));
      const c = document.createElement('canvas');
      c.width = Math.round(img.width * esc2); c.height = Math.round(img.height * esc2);
      c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
      URL.revokeObjectURL(url);
      res(c.toDataURL('image/jpeg', .72).split(',')[1]);
    };
    img.onerror = () => { URL.revokeObjectURL(url); rej(new Error('imagen ilegible')); };
    img.src = url;
  });
}

/* Extrae cuadros: densos en los primeros 3 s (el gancho) y repartidos en el resto */
function framesDeVideo(file) {
  return new Promise((res, rej) => {
    const url = URL.createObjectURL(file);
    const v = document.createElement('video');
    v.preload = 'metadata'; v.muted = true; v.playsInline = true; v.src = url;

    v.onerror = () => { URL.revokeObjectURL(url); rej(new Error('formato de video no soportado por el navegador')); };
    v.onloadedmetadata = async () => {
      let dur = v.duration;
      if (!isFinite(dur) || dur === 0) dur = await forzarDuracion(v);
      if (!isFinite(dur) || dur === 0) { URL.revokeObjectURL(url); rej(new Error('no se pudo leer la duración del video')); return; }
      MEDIA.dur = dur;
      const marcas = [];
      [0.05, 0.6, 1.2, 2.0, 3.0].forEach(t => { if (t < dur) marcas.push(t); });
      [0.25, 0.45, 0.65, 0.85, 0.97].forEach(p => {
        const t = +(dur * p).toFixed(2);
        if (t > 3.2 && !marcas.some(m => Math.abs(m - t) < .4)) marcas.push(t);
      });
      marcas.sort((a, b) => a - b);

      const c = document.createElement('canvas');
      const ancho = 560;
      const out = [];
      try {
        for (const t of marcas) {
          await buscar(v, t);
          const r = (v.videoHeight || 16) / (v.videoWidth || 9);
          c.width = ancho; c.height = Math.round(ancho * r);
          c.getContext('2d').drawImage(v, 0, 0, c.width, c.height);
          out.push({ t, data: c.toDataURL('image/jpeg', .7).split(',')[1] });
        }
      } catch (e) { URL.revokeObjectURL(url); rej(e); return; }
      URL.revokeObjectURL(url);
      res(out);
    };
  });
}
/* algunos MP4/MOV reportan duración infinita hasta que se fuerza un salto largo */
function forzarDuracion(v) {
  return new Promise(res => {
    const to = setTimeout(() => res(v.duration), 3000);
    const ok = () => {
      if (isFinite(v.duration) && v.duration > 0) {
        clearTimeout(to); v.removeEventListener('durationchange', ok);
        v.currentTime = 0; res(v.duration);
      }
    };
    v.addEventListener('durationchange', ok);
    v.currentTime = 1e6;
  });
}

function buscar(v, t) {
  return new Promise((res, rej) => {
    const destino = Math.max(0, Math.min(t, v.duration - 0.05));
    if (Math.abs(v.currentTime - destino) < 0.005 && v.readyState >= 2) { setTimeout(res, 30); return; }
    const to = setTimeout(() => { v.removeEventListener('seeked', ok); res(); }, 6000);
    function ok() { clearTimeout(to); v.removeEventListener('seeked', ok); setTimeout(res, 40); }
    v.addEventListener('seeked', ok);
    v.currentTime = destino;
  });
}

function pintarTira() {
  const cont = $('#strip'); cont.innerHTML = '';
  FRAMES.forEach(f => {
    const d = document.createElement('div');
    d.className = 'frame' + (f.t !== null && f.t <= 3.05 ? ' hook' : '');
    d.innerHTML = `<img src="data:image/jpeg;base64,${f.data}" alt="">
      <span>${f.t !== null ? f.t.toFixed(1) + 's' : '#' + f.idx}</span>`;
    cont.appendChild(d);
  });
  $('#stripWrap').style.display = FRAMES.length ? '' : 'none';
  $('#hookTag').style.display = MEDIA.tipo === 'video' ? '' : 'none';
  $('#stripInfo').textContent = MEDIA.tipo === 'video'
    ? `${MEDIA.dur.toFixed(1)} s · ${FRAMES.length} cuadros`
    : `${FRAMES.length} imágenes`;
}

/* ============================================================
   PROMPT
   ============================================================ */
function construirPrompt(d) {
  const cal = calibrados().slice(-6);
  const aprendido = cal.length ? cal.map(h => {
    const r = rendimientoReal(h.real);
    return `· ${h.nicho} / ${h.formato} · predicho ${h.indice} → real ${r.pct} (${r.pct - h.indice >= 0 ? '+' : ''}${r.pct - h.indice}). Gancho usado: "${(h.resumenGancho || '').slice(0, 90)}"`;
  }).join('\n') : 'Todavía no hay piezas con rendimiento real registrado.';

  return `Eres el analista de contenido de una agencia colombiana de lanzamientos digitales. Trabajas para constructoras, cirujanos plásticos y odontólogos. Tu criterio es el de un editor y estratega con años de piezas publicadas: directo, específico, sin adornos. Nunca elogias de más.

Te entrego cuadros extraídos de una pieza (en orden cronológico, con su segundo indicado) más su guion y su caption. Los cuadros de 0 a 3 segundos son la ventana de gancho.

CONTEXTO DE LA CUENTA
${d.marca || 'Sin contexto de marca cargado.'}

PIEZA
- Nicho: ${d.nicho}
- Formato: ${d.formato}
- Destino: ${d.destino}
- Objetivo comercial: ${d.objetivoTxt}
- Tipo de material: ${d.mediaTipo}${d.dur ? ` · duración ${d.dur.toFixed(1)} s` : ''}
- Notas: ${d.notas || 'ninguna'}

GUION / TEXTO EN PANTALLA
${d.guion || '(no lo entregaron: penaliza el puntaje de guion y dilo explícitamente)'}

CAPTION
${d.caption || '(no lo entregaron: penaliza el puntaje de caption y dilo explícitamente)'}

RENDIMIENTO REAL DE PIEZAS ANTERIORES DE ESTA AGENCIA
${aprendido}

REGLAS DE CRITERIO
1. Califica de 0 a 10 con decimales de 0.5. Un 7 es "publicable"; un 9 o 10 se reserva para piezas excepcionales. La media honesta de contenido de agencia está entre 5.5 y 7.
2. El gancho se juzga solo con lo que ocurre en los primeros 3 segundos: qué se ve en el cuadro 1, si hay movimiento o cambio, si el texto en pantalla genera tensión, si se entiende sin audio.
3. En edición evalúa ritmo, corte, encuadre, luz, color, legibilidad del texto, uso del espacio seguro vertical y coherencia visual entre cuadros. Sé concreto sobre lo que ves.
4. En salud estética y odontología: señala cualquier promesa de resultado, garantía, "0 % de riesgo", antes/después sin consentimiento, o lenguaje sobre peso e imagen corporal que Meta rechaza. Esto es un riesgo de cuenta, no un detalle.
5. Las mejoras deben ser ejecutables en la siguiente grabación o edición. Nada de "mejorar el engagement". Di qué plano, qué frase, qué corte, qué segundo.
6. Escribe en español de Colombia, tuteando al creador.

Devuelve ÚNICAMENTE un objeto JSON válido, sin texto antes ni después, sin bloques de código, con esta forma exacta:

{
  "gancho": {"nota": 0, "lectura": "qué se ve y se lee en los primeros 3 segundos, y por qué funciona o no", "primer_cuadro": "juicio del cuadro 1 aislado", "reescritura": "gancho alternativo listo para grabar, máximo 12 palabras"},
  "edicion": {"nota": 0, "lectura": "análisis de ritmo, encuadre, luz, texto en pantalla", "fallas": ["falla concreta con el segundo aproximado"]},
  "guion": {"nota": 0, "lectura": "estructura, claridad, promesa, cierre", "estructura_detectada": "ej: problema → prueba → CTA", "cierre_sugerido": "cómo debería cerrar"},
  "caption": {"nota": 0, "lectura": "análisis del caption", "reescritura": "caption completo reescrito, listo para copiar, con salto de línea antes del CTA", "hashtags": ["8 hashtags mezclando volumen alto, medio y local"]},
  "riesgo_politicas": {"nivel": "ninguno|bajo|medio|alto", "detalle": "qué frase o imagen lo genera y cómo corregirlo"},
  "publicacion": {"dia_sugerido": "ej: martes", "franja": "ej: 19:30–20:30", "razon": "por qué esa franja para este objetivo y audiencia", "primer_comentario": "texto para fijar como primer comentario"},
  "prueba_ab": "una variante concreta que valga la pena probar contra esta pieza",
  "veredicto": "dos frases: qué es esta pieza y qué hacer con ella (publicar tal cual, ajustar y publicar, regrabar el gancho, descartar)",
  "mejoras": [{"prioridad": "alta|media|baja", "titulo": "acción en 5 palabras", "detalle": "instrucción ejecutable"}]
}`;
}

/* ============================================================
   LLAMADA A LA API
   ============================================================ */
async function analizar() {
  const key = (store.get('key', '') || '').trim();
  if (!key) { estado('Falta la API key. Ve a Ajustes.', 'error'); ir('ajustes'); return; }
  if (!FRAMES.length) { estado('Primero sube el video o las imágenes.', 'error'); return; }

  const d = {
    nicho: $('#nicho').value,
    formato: $('#formato').value,
    destino: $('#destino').value,
    objetivo: $('#objetivo').value,
    objetivoTxt: $('#objetivo').selectedOptions[0].textContent,
    guion: $('#guion').value.trim(),
    caption: $('#caption').value.trim(),
    notas: $('#notas').value.trim(),
    marca: store.get('marca', ''),
    mediaTipo: MEDIA.tipo,
    dur: MEDIA.dur
  };

  const contenido = [];
  FRAMES.forEach(f => {
    contenido.push({ type: 'text', text: f.t !== null ? `Cuadro en ${f.t.toFixed(1)} s:` : `Imagen ${f.idx}:` });
    contenido.push({ type: 'image', source: { type: 'base64', media_type: 'image/jpeg', data: f.data } });
  });
  contenido.push({ type: 'text', text: construirPrompt(d) });

  $('#run').disabled = true;
  estado('Analizando la pieza…', 'cargando');

  try {
    const r = await fetch('https://api.anthropic.com/v1/messages', {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        'x-api-key': key,
        'anthropic-version': '2023-06-01',
        'anthropic-dangerous-direct-browser-access': 'true'
      },
      body: JSON.stringify({
        model: store.get('modelo', 'claude-sonnet-5'),
        max_tokens: 4000,
        messages: [{ role: 'user', content: contenido }]
      })
    });

    if (!r.ok) {
      const t = await r.text();
      let msg = 'Error ' + r.status;
      try { msg = JSON.parse(t).error?.message || msg; } catch (e) { }
      if (r.status === 401) msg = 'La API key no es válida.';
      if (r.status === 429) msg = 'Límite de uso alcanzado. Espera un momento.';
      if (r.status === 400 && /credit|balance/i.test(msg)) msg = 'Sin saldo en la cuenta de Anthropic.';
      throw new Error(msg);
    }

    const data = await r.json();
    const texto = (data.content || []).filter(b => b.type === 'text').map(b => b.text).join('\n');
    const a = JSON.parse(texto.replace(/^[\s\S]*?\{/, '{').replace(/\}[^}]*$/, '}'));

    const notas = {
      gancho: num(a.gancho?.nota), edicion: num(a.edicion?.nota),
      guion: num(a.guion?.nota), caption: num(a.caption?.nota)
    };
    const indice = calcularIndice(notas, d.objetivo);

    const registro = {
      id: Date.now(), fecha: new Date().toISOString(),
      nicho: d.nicho, formato: d.formato, destino: d.destino, objetivo: d.objetivo,
      notas, indice, a,
      resumenGancho: a.gancho?.lectura || '',
      thumb: await miniatura(FRAMES[0].data),
      real: null
    };
    guardar(registro);
    render(registro);
    ir('resultado');
    ocultarEstado();
  } catch (err) {
    console.error(err);
    estado(err.message.slice(0, 160), 'error');
  } finally {
    $('#run').disabled = false;
  }
}
$('#run').addEventListener('click', analizar);

const num = v => Math.max(0, Math.min(10, Math.round((Number(v) || 0) * 2) / 2));

function calcularIndice(n, objetivo) {
  const p = PESOS[objetivo] || PESOS.alcance;
  return Math.round((n.gancho * p.gancho + n.edicion * p.edicion + n.guion * p.guion + n.caption * p.caption) * 10);
}

function miniatura(b64, w = 120) {
  return new Promise(res => {
    const img = new Image();
    img.onload = () => {
      const c = document.createElement('canvas');
      const s = w / img.width;
      c.width = w; c.height = Math.round(img.height * s);
      c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
      res(c.toDataURL('image/jpeg', .55).split(',')[1]);
    };
    img.onerror = () => res('');
    img.src = 'data:image/jpeg;base64,' + b64;
  });
}

/* ============================================================
   RENDER DEL RESULTADO
   ============================================================ */
const color = n => n >= 8 ? 'var(--lime)' : n >= 6.5 ? 'var(--cyan)' : n >= 5 ? 'var(--amber)' : 'var(--magenta)';
const etiqueta = i => i >= 80 ? 'Publicar tal cual' : i >= 65 ? 'Ajustar y publicar' : i >= 50 ? 'Necesita trabajo' : 'Regrabar';

function render(reg) {
  ULTIMO = reg;
  const a = reg.a, n = reg.notas, i = reg.indice;
  const circ = 2 * Math.PI * 46;
  const ventana = ventanas();
  const dia = (a.publicacion?.dia_sugerido || '').toLowerCase().slice(0, 3);
  const horasDia = ventana[dia] ? ventana[dia].join(' · ') : '';

  const H = `
  <div class="verdict">
    <div class="dial">
      <svg width="108" height="108">
        <circle cx="54" cy="54" r="46" stroke="var(--panel-2)" stroke-width="9" fill="none"/>
        <circle cx="54" cy="54" r="46" stroke="${color(i / 10)}" stroke-width="9" fill="none"
          stroke-linecap="round" stroke-dasharray="${circ}" stroke-dashoffset="${circ - circ * i / 100}"/>
      </svg>
      <div class="val"><b>${i}</b><span>ÍNDICE</span></div>
    </div>
    <div class="verdict-txt">
      <h3>${etiqueta(i)}</h3>
      <p>${esc(a.veredicto || '')}</p>
    </div>
  </div>

  <div class="scores">
    ${tarjeta('Gancho', n.gancho)}${tarjeta('Edición', n.edicion)}
    ${tarjeta('Guion', n.guion)}${tarjeta('Caption', n.caption)}
  </div>

  ${a.riesgo_politicas && a.riesgo_politicas.nivel !== 'ninguno' ? `
  <div class="block"><h3>Riesgo de políticas · ${esc(a.riesgo_politicas.nivel)}</h3>
    <div class="warn">${esc(a.riesgo_politicas.detalle)}</div></div>` : ''}

  <div class="block"><h3>Primeros 3 segundos</h3>
    <ul class="list">
      <li class="hi"><b>Lectura</b>${esc(a.gancho?.lectura)}</li>
      <li><b>Cuadro 1</b>${esc(a.gancho?.primer_cuadro)}</li>
      <li class="mid"><b>Gancho alternativo</b>${esc(a.gancho?.reescritura)}</li>
    </ul>
  </div>

  <div class="block"><h3>Edición</h3>
    <ul class="list">
      <li><b>Lectura</b>${esc(a.edicion?.lectura)}</li>
      ${(a.edicion?.fallas || []).map(f => `<li class="mid"><b>Falla</b>${esc(f)}</li>`).join('')}
    </ul>
  </div>

  <div class="block"><h3>Guion</h3>
    <ul class="list">
      <li><b>Estructura detectada</b>${esc(a.guion?.estructura_detectada)}</li>
      <li><b>Lectura</b>${esc(a.guion?.lectura)}</li>
      <li class="mid"><b>Cierre sugerido</b>${esc(a.guion?.cierre_sugerido)}</li>
    </ul>
  </div>

  <div class="block"><h3>Caption reescrito</h3>
    <div class="rewrite" id="capOut">${esc(a.caption?.reescritura)}</div>
    <div class="split" style="margin:9px 0 12px">
      <button class="btn btn-sm" id="copiar">Copiar caption</button>
    </div>
    <div class="chips">${(a.caption?.hashtags || []).map(h => `<span class="chip">${esc(h)}</span>`).join('')}</div>
    <ul class="list" style="margin-top:10px"><li><b>Lectura</b>${esc(a.caption?.lectura)}</li></ul>
  </div>

  <div class="block"><h3>Cuándo publicar</h3>
    <div class="slot">
      <div class="big">${esc(a.publicacion?.franja || '—')}<small>${esc((a.publicacion?.dia_sugerido || '').toUpperCase())}</small></div>
      <p>${esc(a.publicacion?.razon)}${horasDia ? `<br><span class="tt">Tus ventanas ese día: ${horasDia}</span>` : ''}</p>
    </div>
    ${a.publicacion?.primer_comentario ? `<ul class="list" style="margin-top:8px"><li><b>Primer comentario</b>${esc(a.publicacion.primer_comentario)}</li></ul>` : ''}
  </div>

  <div class="block"><h3>Mejoras para la siguiente</h3>
    <ul class="list">
      ${(a.mejoras || []).map(m => `<li class="${m.prioridad === 'alta' ? 'hi' : m.prioridad === 'media' ? 'mid' : ''}">
        <b>${esc(m.prioridad)}</b><strong>${esc(m.titulo)}</strong> — ${esc(m.detalle)}</li>`).join('')}
      ${a.prueba_ab ? `<li><b>Prueba A/B</b>${esc(a.prueba_ab)}</li>` : ''}
    </ul>
  </div>

  <div class="card" style="margin-top:16px">
    <h2>Rendimiento real</h2>
    <div class="hint" style="margin-bottom:12px">Cuando la pieza lleve 48–72 h publicada, vuelve y registra los números. Así CORTE aprende de tus cuentas.</div>
    ${formReal(reg)}
  </div>`;

  $('#resultado').innerHTML = H;
  requestAnimationFrame(() => $$('#resultado .bar>i').forEach(b => b.style.width = b.dataset.w));
  $('#copiar')?.addEventListener('click', () => {
    navigator.clipboard.writeText(a.caption?.reescritura || '').then(() => estado('Caption copiado'));
  });
  enlazarFormReal(reg);
}

function tarjeta(k, n) {
  return `<div class="score"><div class="k">${k}</div>
    <div class="n" style="color:${color(n)}">${n.toFixed(1)}<i>/10</i></div>
    <div class="bar"><i data-w="${n * 10}%" style="width:0;background:${color(n)}"></i></div></div>`;
}

/* ============================================================
   RENDIMIENTO REAL Y CALIBRACIÓN
   ============================================================ */
function formReal(reg) {
  const r = reg.real || {};
  const f = (id, lab, val, ph) => `<div class="field"><label for="${id}">${lab}</label>
    <input type="number" id="${id}" value="${val ?? ''}" placeholder="${ph}" inputmode="decimal"></div>`;
  return `<div class="grid2">
    ${f('r_views', 'Reproducciones', r.views, '12500')}
    ${f('r_ret', 'Retención media %', r.retencion, '38')}
    ${f('r_guard', 'Guardados', r.guardados, '120')}
    ${f('r_comp', 'Compartidos', r.compartidos, '84')}
    ${f('r_com', 'Comentarios', r.comentarios, '31')}
    ${f('r_leads', 'Chats de WhatsApp', r.leads, '9')}
  </div>
  <button class="btn btn-block" id="guardarReal">Guardar rendimiento</button>
  <div id="realOut" style="margin-top:12px">${reg.real ? bloqueReal(reg) : ''}</div>`;
}

function enlazarFormReal(reg) {
  $('#guardarReal')?.addEventListener('click', () => {
    const v = id => { const x = parseFloat($('#' + id).value); return isNaN(x) ? null : x; };
    const real = {
      views: v('r_views'), retencion: v('r_ret'), guardados: v('r_guard'),
      compartidos: v('r_comp'), comentarios: v('r_com'), leads: v('r_leads')
    };
    if (!real.views) { estado('Necesito al menos las reproducciones.', 'error'); return; }
    const otras = ['retencion', 'guardados', 'compartidos', 'comentarios', 'leads'].filter(k => real[k] !== null);
    if (!otras.length) { estado('Con solo las reproducciones no puedo medir nada. Agrega retención, guardados o compartidos.', 'error'); return; }
    reg.real = real;
    actualizar(reg);
    $('#realOut').innerHTML = bloqueReal(reg);
    pintarHistorial();
    estado('Rendimiento guardado');
  });
}

/* Convierte las métricas reales en un 0-100. Solo pesa las métricas que sí registraste:
   si dejas un campo vacío, su peso se reparte entre las demás en lugar de contar como cero. */
function rendimientoReal(r) {
  if (!r || !r.views) return { pct: 0, partes: {} };
  const pc = x => x / r.views * 100;
  const cap = (x, b) => Math.min(1, Math.max(0, x / b));
  const def = [
    ['Retención', .30, r.retencion, v => cap(v, BENCH.retencion)],
    ['Guardados', .20, r.guardados, v => cap(pc(v), BENCH.guardados)],
    ['Compartidos', .22, r.compartidos, v => cap(pc(v), BENCH.compartidos)],
    ['Comentarios', .13, r.comentarios, v => cap(pc(v), BENCH.comentarios)],
    ['Leads', .15, r.leads, v => cap(pc(v), BENCH.leads)]
  ].filter(([, , v]) => v !== null && v !== undefined && v !== '');

  if (!def.length) return { pct: 0, partes: {} };
  const total = def.reduce((a, [, p]) => a + p, 0);
  const partes = {}; let s = 0;
  def.forEach(([k, p, v, f]) => { partes[k] = f(v); s += partes[k] * (p / total); });
  return { pct: Math.round(s * 100), partes };
}

function bloqueReal(reg) {
  const r = rendimientoReal(reg.real);
  const d = r.pct - reg.indice;
  const txt = Math.abs(d) <= 8 ? 'La predicción dio en el blanco.'
    : d > 0 ? 'Rindió por encima de lo previsto: revisa qué hizo distinto este gancho.'
      : 'Rindió por debajo de lo previsto: el problema pudo estar en distribución, horario o audiencia, no solo en la pieza.';
  return `<div class="slot">
    <div class="big" style="color:${color(r.pct / 10)}">${r.pct}<small>REAL</small></div>
    <p><b>${d >= 0 ? '+' : ''}${d}</b> frente al índice predicho (${reg.indice}).<br>${txt}</p>
  </div>
  <div class="chips" style="margin-top:9px">${Object.entries(r.partes).map(([k, v]) =>
    `<span class="chip">${k} ${Math.round(v * 100)}%</span>`).join('')}</div>`;
}

/* ============================================================
   HISTORIAL
   ============================================================ */
const historial = () => store.get('historial', []);
const calibrados = () => historial().filter(h => h.real && h.real.views);
function guardar(reg) {
  const h = historial(); h.unshift(reg);
  store.set('historial', h.slice(0, 60)); pintarHistorial();
}
function actualizar(reg) {
  const h = historial().map(x => x.id === reg.id ? reg : x);
  store.set('historial', h); pintarHistorial();
}

function pintarHistorial() {
  const h = historial();
  $('#historial').innerHTML = h.length ? h.map(x => {
    const r = x.real ? rendimientoReal(x.real).pct : null;
    return `<div class="row" data-id="${x.id}">
      ${x.thumb ? `<img src="data:image/jpeg;base64,${x.thumb}" alt="">` : '<img alt="">'}
      <div class="meta">
        <b>${esc(x.a?.gancho?.reescritura || x.nicho)}</b>
        <span>${new Date(x.fecha).toLocaleDateString('es-CO', { day: '2-digit', month: 'short' })} · ${esc(x.formato)} · ${esc(x.nicho).slice(0, 22)}</span>
      </div>
      <div class="num" style="color:${color(x.indice / 10)}">${x.indice}<small>PREDICHO</small></div>
      ${r !== null ? `<div class="num" style="color:${color(r / 10)}">${r}<small>REAL</small></div>` : ''}
    </div>`;
  }).join('') : `<div class="empty"><b>Sin piezas analizadas</b>Sube tu primer reel en la pestaña Analizar.</div>`;

  const c = calibrados();
  if (c.length < 3) {
    $('#calib').innerHTML = `<div class="hint">Van ${c.length} de 3 piezas con rendimiento real. Con tres ya puedo mostrarte la desviación de mi criterio frente a tus resultados.</div>`;
  } else {
    const ds = c.map(x => rendimientoReal(x.real).pct - x.indice);
    const media = Math.round(ds.reduce((a, b) => a + b, 0) / ds.length);
    const abs = Math.round(ds.reduce((a, b) => a + Math.abs(b), 0) / ds.length);
    $('#calib').innerHTML = `<div class="slot">
      <div class="big" style="color:${abs <= 12 ? 'var(--lime)' : abs <= 22 ? 'var(--amber)' : 'var(--magenta)'}">${abs}<small>ERROR MEDIO</small></div>
      <p>${c.length} piezas calibradas. Sesgo: <b>${media >= 0 ? '+' : ''}${media}</b> —
      ${media > 8 ? 'estoy siendo más duro que tus resultados reales.' : media < -8 ? 'estoy siendo más optimista que tus resultados reales.' : 'el criterio está alineado con tus resultados.'}</p>
    </div>`;
  }
}

$('#historial').addEventListener('click', e => {
  const row = e.target.closest('.row'); if (!row) return;
  const reg = historial().find(x => x.id == row.dataset.id);
  if (reg) { render(reg); ir('resultado'); }
});

/* ============================================================
   AJUSTES
   ============================================================ */
function ventanas() { return store.get('ventanas', VENTANAS_DEF); }

function pintarNichos() {
  const lista = store.get('nichos', NICHOS_DEF);
  $('#nicho').innerHTML = lista.map(n => `<option>${esc(n)}</option>`).join('');
  $('#nichos').value = lista.join('\n');
}

function pintarVentanas() {
  const v = ventanas();
  $('#ventanas').innerHTML = Object.keys(VENTANAS_DEF).map(d => `
    <div class="field" style="display:flex;align-items:center;gap:10px;margin-bottom:8px">
      <label style="width:34px;margin:0;padding-top:2px">${d}</label>
      <input type="text" data-dia="${d}" value="${(v[d] || []).join(', ')}" placeholder="06:30, 12:30, 19:30">
    </div>`).join('');
  $$('#ventanas input').forEach(i => i.addEventListener('change', () => {
    const nv = ventanas();
    nv[i.dataset.dia] = i.value.split(',').map(s => s.trim()).filter(Boolean);
    store.set('ventanas', nv); estado('Ventanas guardadas');
  }));
}

$('#key').addEventListener('change', e => { store.set('key', e.target.value.trim()); estado('Llave guardada'); });
$('#modelo').addEventListener('change', e => { store.set('modelo', e.target.value); estado('Modelo: ' + e.target.value); });
$('#marca').addEventListener('change', e => { store.set('marca', e.target.value); estado('Contexto guardado'); });
$('#nichos').addEventListener('change', e => {
  const l = e.target.value.split('\n').map(s => s.trim()).filter(Boolean);
  store.set('nichos', l.length ? l : NICHOS_DEF); pintarNichos(); estado('Nichos actualizados');
});

$('#export').addEventListener('click', () => {
  const blob = new Blob([JSON.stringify(historial(), null, 2)], { type: 'application/json' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = `corte-historial-${new Date().toISOString().slice(0, 10)}.json`;
  a.click(); URL.revokeObjectURL(a.href);
});

$('#import').addEventListener('click', () => {
  const inp = document.createElement('input');
  inp.type = 'file'; inp.accept = 'application/json';
  inp.onchange = async () => {
    try {
      const data = JSON.parse(await inp.files[0].text());
      if (!Array.isArray(data)) throw new Error('formato');
      const mezcla = [...data, ...historial()];
      const unicos = [...new Map(mezcla.map(x => [x.id, x])).values()].sort((a, b) => b.id - a.id);
      store.set('historial', unicos.slice(0, 60)); pintarHistorial(); estado('Historial importado');
    } catch (e) { estado('El archivo no tiene el formato de CORTE.', 'error'); }
  };
  inp.click();
});

$('#wipe').addEventListener('click', () => {
  if (!confirm('Se borran historial, llave y ajustes de este dispositivo. ¿Seguir?')) return;
  ['historial', 'key', 'marca', 'nichos', 'ventanas', 'modelo'].forEach(store.del);
  location.reload();
});

/* ============================================================
   ARRANQUE
   ============================================================ */
(function init() {
  $('#key').value = store.get('key', '');
  $('#modelo').value = store.get('modelo', 'claude-sonnet-5');
  $('#marca').value = store.get('marca', '');
  pintarNichos(); pintarVentanas(); pintarHistorial();

  let ok = true;
  try { localStorage.setItem('__t', '1'); localStorage.removeItem('__t'); } catch (e) { ok = false; }
  $('#storeInfo').textContent = ok
    ? `${historial().length} piezas guardadas en este dispositivo.`
    : 'Este navegador bloquea el almacenamiento: los datos durarán solo mientras la pestaña esté abierta. Abre la app desde su propia URL, no dentro de una vista previa.';

  $('#runHint').textContent = 'El análisis toma entre 20 y 40 segundos.';

  if ('serviceWorker' in navigator && location.protocol === 'https:') {
    navigator.serviceWorker.register('sw.js').catch(() => { });
  }
})();
