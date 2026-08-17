# CORTE

Análisis de contenido antes de publicar. Subes el video o el carrusel, pegas el guion y el caption, y recibes cuatro calificaciones de 0 a 10 —gancho, edición, guion, caption—, un índice de potencial, la franja de publicación sugerida y las mejoras concretas para la siguiente pieza.

Después de publicar registras el rendimiento real y la app compara su predicción contra tus números. Esos casos calibrados viajan como contexto en cada análisis nuevo: el criterio se va ajustando a tus cuentas en vez de quedarse en una opinión genérica.

Es una web app sin backend ni build. Se sirve como archivos estáticos y se instala como aplicación en Mac y en Android.

---

## 1. Publicar en GitHub Pages

1. Crea un repositorio nuevo. Puede ser público o privado (Pages funciona en privado con cuenta Pro).
2. Sube estos archivos a la raíz del repo:

```
index.html
app.js
manifest.json
sw.js
icon.svg
icon-192.png
icon-512.png
README.md
```

Por la web: **Add file → Upload files**, arrastra todo, **Commit changes**.

Por terminal, desde la carpeta descargada:

```bash
git init
git add .
git commit -m "CORTE v1"
git branch -M main
git remote add origin https://github.com/TU-USUARIO/corte.git
git push -u origin main
```

3. En el repo: **Settings → Pages → Source: Deploy from a branch → Branch: `main` / `root` → Save**.
4. Espera un minuto. Tu URL queda en `https://TU-USUARIO.github.io/corte/`.

HTTPS es obligatorio para que funcionen la instalación y el modo sin conexión. GitHub Pages ya lo trae.

---

## 2. Cargar la llave

En **Ajustes**, pega tu API key de Anthropic (`console.anthropic.com` → API keys). Se guarda en el almacenamiento local del dispositivo: no entra al repositorio ni sale del navegador salvo hacia la API.

Llena también **Contexto de tus cuentas**: reglas de marca, restricciones legales, tono, procedimientos que no se promocionan. Ese texto entra en todos los análisis y es lo que separa un análisis útil de uno genérico.

**Costo aproximado por análisis** (10 cuadros + textos, con `claude-sonnet-5`): entre USD 0,02 y 0,05. Unos 40 análisis al mes salen por menos de dos dólares. Si quieres bajarlo, usa `claude-haiku-4-5`; si quieres el criterio más fino para piezas de lanzamiento, `claude-opus-5`.

---

## 3. Instalar en tus equipos

**MacBook Air M4 (Chrome o Edge)** — abre la URL y haz clic en el ícono de instalar de la barra de direcciones. Queda como app en el Launchpad, con ventana propia.

**MacBook Air M4 (Safari)** — menú Archivo → *Añadir al Dock*.

**Xiaomi 15T Pro (Chrome)** — abre la URL, menú ⋮ → *Añadir a la pantalla de inicio* → *Instalar*. Queda con ícono propio, sin barra del navegador y con acceso directo a la cámara y la galería al subir archivos.

El historial vive en cada dispositivo por separado. Para pasarlo del computador al celular: **Ajustes → Exportar historial**, y en el otro equipo **Importar historial**.

---

## 4. Cómo usarla bien

**Pega siempre el guion.** La app ve los cuadros, no oye el audio. Sin el texto hablado, la nota de guion baja y el análisis del gancho se queda a medias. Pega lo que se dice y lo que aparece escrito en pantalla.

**Ajusta las ventanas de publicación.** Las horas que trae por defecto son un punto de partida para Colombia, no un dato de tu audiencia. Ábrelas en Instagram → Insights → Audiencia → horas activas, y reemplázalas en Ajustes. Ahí el horario sugerido deja de ser una suposición.

**Registra el rendimiento real a las 48–72 horas.** Es lo que convierte la herramienta en un sistema. Con tres piezas calibradas la pestaña Historial empieza a mostrarte si el criterio es más duro o más blando que tus resultados reales.

**Lee el índice como lo que es.** Es una ponderación de cuatro juicios cualitativos según tu objetivo comercial, no una predicción de alcance. Un 82 no significa que el reel vaya a explotar: significa que la pieza no tiene fallas evidentes que la frenen. La distribución la deciden la cuenta, el tema y el algoritmo.

Los pesos por objetivo están en `app.js`, en la constante `PESOS`. Los benchmarks de rendimiento real, en `BENCH`. Cámbialos cuando tengas suficientes datos propios para saber qué es bueno en tus cuentas.

---

## 5. Esconder la llave (opcional)

En el navegador, la key es visible para quien tenga el dispositivo desbloqueado y sepa dónde mirar. Para uso personal en tus equipos es aceptable. Si vas a darle acceso al equipo de la agencia, monta un proxy gratuito en Cloudflare Workers:

```js
export default {
  async fetch(req, env) {
    if (req.method === 'OPTIONS') return new Response(null, { headers: cors });
    const r = await fetch('https://api.anthropic.com/v1/messages', {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        'x-api-key': env.ANTHROPIC_KEY,   // guardada como secret en Cloudflare
        'anthropic-version': '2023-06-01'
      },
      body: await req.text()
    });
    return new Response(await r.text(), { headers: { ...cors, 'content-type': 'application/json' } });
  }
};
const cors = {
  'Access-Control-Allow-Origin': 'https://TU-USUARIO.github.io',
  'Access-Control-Allow-Headers': 'content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS'
};
```

Luego, en `app.js`, cambia la URL del `fetch` por la de tu worker y borra las cabeceras `x-api-key` y `anthropic-dangerous-direct-browser-access`.

---

## Si algo falla

**"La API key no es válida"** — sobra un espacio al pegarla, o la key fue revocada.

**"Formato de video no soportado"** — Safari y Chrome no leen todos los códecs. Los MOV de iPhone en HEVC fallan en Chrome; ábrelos en Safari o exporta el video en H.264 desde el editor.

**La tira de cuadros sale negra** — el video se subió antes de terminar de copiarse, o es un códec que el navegador decodifica pero no puede dibujar. Vuelve a subirlo.

**No aparece la opción de instalar** — la URL debe ser `https` y `sw.js` debe estar en la raíz junto a `index.html`.

**Se perdió el historial** — el navegador limpió el almacenamiento local. Exporta con frecuencia si el historial te importa.
