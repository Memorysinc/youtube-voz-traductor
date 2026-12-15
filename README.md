<div align="center">

<p><b>🇪🇸 Español</b> · <a href="README.en.md">🇺🇸 English</a></p>

<img src="docs/banner.jpg" alt="YouTube Voz Traductor Banner" width="100%" />

<br /><br />

<img src="icons/icon128.png" alt="YouTube Voz Traductor Icon" width="88" />

# YouTube Voz Traductor

**Mira cualquier video, serie o drama en YouTube en cualquier idioma como si estuviera doblado al tuyo.**  
Adaptado especialmente para **series y discusiones rápidas**: traduce los subtítulos al instante y los lee en voz alta con **Lector inteligente hasta `3.00x`**, **selector de subtítulo de origen**, **atenuación de audio**, **subtítulos bilingües**, **transparencia en tiempo real** e **interfaz en 10 idiomas**.

<br />

![Chrome MV3](https://img.shields.io/badge/Chrome-Manifest%20V3-4285F4?style=for-the-badge&logo=googlechrome&logoColor=white)
![Version](https://img.shields.io/badge/Versi%C3%B3n-1.1.3-FF4E5B?style=for-the-badge)
![Target Languages](https://img.shields.io/badge/36%20Idiomas-Doblaje%20y%20Traducci%C3%B3n-A855F7?style=for-the-badge)
![UI Languages](https://img.shields.io/badge/10%20Idiomas-Interfaz%20%2B%20Auto-38BDF8?style=for-the-badge)
![No API Key](https://img.shields.io/badge/Sin%20API%20Keys-100%25%20Gratis-22C55E?style=for-the-badge)
![License](https://img.shields.io/badge/Licencia-MIT-F59E0B?style=for-the-badge)

<br />

<a href="https://github.com/Memorysinc/youtube-voz-traductor/releases/latest/download/youtube-voz-traductor-v1.1.3.zip">
  <img src="https://img.shields.io/badge/%E2%AC%87%EF%B8%8F%20Descargar%20ZIP%20Listo%20para%20Chrome-v1.1.3-FF2E4D?style=for-the-badge" alt="Descargar ZIP v1.1.3" />
</a>

</div>

---

## Vista previa en acción

<table>
  <tr>
    <td width="68%" valign="top">
      <img src="docs/youtube-live-preview.png" alt="Subtítulos bilingües y botón en el reproductor de YouTube" width="100%" />
      <p align="center"><sub><b>Reproductor de YouTube:</b> botón nativo iluminado junto a <code>CC</code>, indicador en vivo de velocidad (<code>AUTO 1.04x · DE → ES</code>) y subtítulo bilingüe.</sub></p>
    </td>
    <td width="32%" valign="top">
      <img src="docs/popup-preview.png" alt="Panel de configuración de YouTube Voz Traductor" width="100%" />
      <p align="center"><sub><b>Panel de control:</b> selector <code>🌐</code> de idioma arriba, voz, límites de velocidad y opacidad en vivo.</sub></p>
    </td>
  </tr>
</table>

### Niveles de transparencia en tiempo real

Ajusta el fondo de `0%` a `100%` (con accesos rápidos **`0%`**, **`35%`**, **`75%`**, **`100%`**) y la opacidad del texto sin recargar el video:

<p align="center">
  <img src="docs/transparency-modes.png" alt="Comparativa de transparencia: 0%, 35% y 85%" width="100%" />
</p>

---

## Instalación rápida desde ZIP (sin programar, en 30 segundos)

1. Haz clic en el botón **[Descargar ZIP Listo para Chrome (v1.1.3)](https://github.com/Memorysinc/youtube-voz-traductor/releases/latest/download/youtube-voz-traductor-v1.1.3.zip)** (o entra a **[Releases](https://github.com/Memorysinc/youtube-voz-traductor/releases)**).
2. **Descomprime** el archivo `.zip` (clic derecho → *Extraer todo...*).
3. Abre Google Chrome y entra en **`chrome://extensions`**.
4. Activa el interruptor **Modo de desarrollador** (esquina superior derecha).
5. Haz clic en **Cargar descomprimida** (`Load unpacked`) y selecciona la carpeta descomprimida **`youtube-voz-traductor`** (la que contiene `manifest.json`).
6. Abre cualquier video en YouTube, pulsa el botón de **altavoz** junto a `CC` en el reproductor o abre el icono de la extensión. Puedes cambiar el idioma de toda la interfaz en cualquier momento desde el selector **`🌐`** arriba a la derecha.

---

## ¿Qué hace que sea diferente?

- **Adaptado para series, dramas y discusiones rápidas (`Lector inteligente` `2.50x` / `3.00x`)**  
  En series y escenas con discusiones o diálogos encadenados sin pausa, el **Lector inteligente** (activado por defecto en **`3.00x`**, elegible entre `2.50x` y `3.00x` o desactivable) acelera automáticamente (`⚡`) para seguirle el ritmo real a la escena sin quedarse atrás ni pisar frases.
- **Elige el subtítulo de origen (`Automático` o cualquier pista del video)**  
  Por defecto selecciona automáticamente el mejor subtítulo disponible, pero también puedes elegir exactamente cuál de todos los subtítulos del video (manuales, automáticos u otros idiomas) quieres que traduzca y lea.
- **Velocidad automática con límites humanos (`1.00x` – `2.50x` por defecto, hasta `3.00x`)**  
  Configura tus propios topes mínimo (`0.85x–3.00x`) y máximo (`1.10x–3.00x`) o cambia a **Velocidad Manual** (`0.75x–3.00x`) con un clic.
- **Pausa configurable entre subtítulos (`0.05s` – `2.00s`, por defecto `0.05s`)**  
  Incluye accesos rápidos (`0.05s`, `0.10s`, `0.50s`, `1.00s`) y recorta los silencios muertos del sintetizador de voz para evitar que las pausas entre subtítulos cortos encadenados se acumulen.
- **Cola secuencial sin cortes a mitad de frase**  
  Si un subtítulo largo sigue leyéndose cuando aparece el siguiente, termina la frase actual completa antes de pasar a la siguiente, manteniendo sincronización fluida sin cortar oraciones por la mitad.
- **36 idiomas de destino + 10 idiomas de interfaz (`+ Auto`)**  
  Detecta el idioma original automáticamente y traduce hacia Español, English, Português, Français, Deutsch, Italiano, 日本語, 한국어, 中文, Русский, العربية, हिन्दी y 24 idiomas más. Cambia el idioma del panel y tooltips al instante desde el selector **`🌐`** en la cabecera.
- **Subtítulos bilingües y personalizables**  
  Activa **Mostrar texto original** para aprender idiomas mientras ves videos, elige tamaño (`Pequeño`, `Mediano`, `Grande`) y controla opacidad de fondo y texto al instante.
- **Atenuación inteligente del audio (Audio Ducking)**  
  Baja suavemente el volumen del video original cuando la voz habla y lo restaura automáticamente al terminar cada frase.
- **Cero cuentas y cero claves API**  
  Funciona directo en tu navegador aprovechando las pistas de YouTube y la síntesis de voz nativa de Chrome/Windows (`speechSynthesis`), eligiendo automáticamente la mejor voz natural disponible y permitiéndote probarla antes de reproducir.

---

## Cómo funciona por dentro

```mermaid
flowchart LR
    A["YouTube Player & Red (/api/timedtext)"] --> B["page-bridge.js (MAIN)"]
    B --> C["subtitle-engine.js\nParser JSON3/XML + Unión de frases"]
    C --> D["background.js\nTraducción por lotes + Caché LRU"]
    D --> E["AdaptiveSpeedController\nRitmo sincronizado + Límites min/max"]
    E --> F["SpeechEngine + AudioDuckingManager\nVoz en tiempo real + Overlay transparente"]
```

1. **Captura en 3 niveles**: Lee las pistas oficiales/automáticas de YouTube, intercepta `/api/timedtext` con su token activo y, si hace falta, usa un observador del DOM en vivo como respaldo.
2. **Pre-traducción anticipada**: Traduce los próximos subtítulos en lotes antes de que aparezcan y los guarda en caché LRU en memoria para evitar pausas.
3. **Sincronización continua**: Calibra la velocidad real de la voz elegida y adapta el ritmo respetando la velocidad del reproductor (`1x`, `1.5x`, `2x`) y tus límites configurados.

---

## Idiomas soportados

<details>
<summary><b>Ver los 36 idiomas de doblaje/traducción y los 10 idiomas de interfaz</b></summary>

<br />

- **Interfaz del panel (10 + `Auto`)**: Español, English, Português, Français, Deutsch, Italiano, 日本語, 한국어, 中文, Русский.
- **Idiomas de salida (36)**: Español, Español (Latinoamérica), English, Português, Português (Brasil), Français, Deutsch, Italiano, 日本語, 한국어, 中文 (简体), 中文 (繁體), Русский, العربية, हिन्दी, Nederlands, Polski, Türkçe, Svenska, Українська, Tiếng Việt, ไทย, Bahasa Indonesia, Bahasa Melayu, Čeština, Ελληνικά, עברית, Română, Magyar, Dansk, Suomi, Norsk, Català, Filipino, বাংলা, اردو.

</details>

---

## Estructura del proyecto

```text
youtube-voz-traductor/
├── manifest.json              # Configuración Chrome Manifest V3 (v1.1.3)
├── background.js              # Service worker: traducción por lotes, caché LRU y migración
├── page-bridge.js             # Puente en mundo MAIN para pistas e intercepción timedtext
├── content.js                 # Motor de sincronización, TTS, atenuación de audio y UI en video
├── content.css                # Estilos del botón nativo y subtítulos transparentes/bilingües
├── popup.html / .css / .js    # Panel de control multiidioma y prueba de voz
├── lib/
│   ├── i18n.js                # 36 idiomas de destino + diccionarios en 10 idiomas
│   └── subtitle-engine.js     # Parser JSON3/XML/SRV3 y AdaptiveSpeedController
├── icons/                     # Iconos transparentes (16px, 48px, 128px)
└── docs/                      # Banner y capturas reales de la extensión
```

---

<div align="center">
  Hecho por <a href="https://github.com/Memorysinc">Memorysinc</a> · Bajo <a href="LICENSE">Licencia MIT</a>
</div>
