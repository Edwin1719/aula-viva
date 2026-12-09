# Aula Viva

Tutor virtual multimodal en tiempo real: voz, cámara y pantalla con Gemini Live, avatares 3D con lip-sync, un avatar 2D animado y transcripción de LaTeX y código.

El estudiante habla o escribe; Gemini Live responde con audio, mientras el avatar 3D mueve la boca y parpadea, o el avatar 2D reacciona a la voz. La transcripción muestra las fórmulas en LaTeX y el código formateado.

![](https://rpatechnologies.es/wp-content/uploads/2025/02/55c9c927-36d9-4963-afef-676a2324b711.webp)

## Funcionalidades

- Conversación por voz con Gemini Live y corte natural de turno.
- Clases largas: compresión de contexto y reconexión automática con reanudación de sesión.
- Cámara web y pantalla compartida como entrada visual.
- Capturas HD bajo demanda.
- Transcripción en vivo con LaTeX y bloques de código.
- Avatar 3D VRM con lip-sync por MFCC, parpadeo, mirada y movimiento de cabeza.
- Avatar 2D desde una foto: respiración, escala reactiva a la voz, brillo y barrido al observar.
- Varias personas docentes, voces, niveles e idiomas.
- Pizarra automática para fórmulas y código.

## Stack

- React 19, Vite 8, Tailwind CSS 4
- Three.js y `@pixiv/three-vrm`
- `three-vrm-lip-sync` + `wlipsync` para el lip-sync
- Express + WebSocket en el servidor
- `@google/genai` para Gemini Live
- KaTeX para matemáticas
- Vitest 5, Testing Library y jsdom para pruebas

## Requisitos

- Node.js 24 o superior (recomendado 24 LTS o 26). El arranque de producción usa el type stripping nativo; en 22.12 haría falta añadir `--experimental-strip-types`.
- npm
- Una API key de Gemini

## Configuración

```bash
npm install
cp .env.example .env      # Windows: copy .env.example .env
```

Edita `.env` y pega tu clave:

```env
GEMINI_API_KEY=tu_clave
```

Después:

```bash
npm run dev
```

La app queda en `http://localhost:3000`.

## Variables de entorno

| Variable | Obligatoria | Descripción |
|---|---|---|
| `GEMINI_API_KEY` | Sí | Clave del Gemini Developer API |
| `GEMINI_API_BASE_URL` | No | Raíz del endpoint; por defecto `https://generativelanguage.googleapis.com/` |
| `PORT` | No | Puerto del servidor; por defecto `3000` |
| `HOST` | No | Interfaz de escucha; por defecto `127.0.0.1` en desarrollo y `0.0.0.0` en producción |
| `APP_URL` | No | URL pública de la app; su host también se acepta como origen del WebSocket |

## Scripts

| Comando | Uso |
|---|---|
| `npm run dev` | Servidor de desarrollo con Vite |
| `npm run build` | Build de producción en `dist/` |
| `npm start` | Sirve el build de producción con `--production` (multiplataforma) |
| `npm run clean` | Elimina `dist/` y artefactos de build en Windows, macOS y Linux |
| `npm run lint` | Typecheck con TypeScript (`strict`) |
| `npm test` | Ejecuta la suite completa una vez |
| `npm run test:watch` | Suite en modo watch |

## Tests

La suite no llama a Gemini: el servidor se crea con un cliente falso y la UI con el hook mockeado. No necesitas `GEMINI_API_KEY` para ejecutarla.

```bash
npm test
npm run test:watch
```

Cubre:

- Unidades de audio (RMS, PCM16), configuración de lección, mapeo de eventos de Gemini, transcripción (incluido el tope de 300 mensajes) y datos de personas.
- Assets: VRM con humanoid y expresiones, y retrato WebP del avatar 2D.
- Integración WebSocket real con puerto efímero: `start`, audio, video, snapshot, texto, actualización de contexto, `stop`, errores, origen, payload, límite de conexiones, reconexión y reanudación de sesión.
- Integración de UI con jsdom: inicio/fin de clase, pestañas, composer de texto, controles de cámara/pantalla/micrófono/pausa/snapshot y banner de error.
- Avatar 2D: render del retrato de la persona y transformación reactiva al nivel de voz.
- Ciclo de vida del hook en vivo: el micrófono se detiene al terminar o fallar la sesión, al reemplazarse el WebSocket, y las métricas de audio se publican a ~15 fps sin re-renderizar en reposo.

## Arquitectura

```text
Navegador
  micrófono ── PCM 16 kHz ──┐
  cámara/pantalla ─ JPEG ───┤
  texto ────────────────────┤
                            ▼
                    WebSocket /ws/live
                            │
                    Servidor Express
                            │
                    Gemini Live API
                            │
               audio PCM 24 kHz + texto
                            │
                    WebSocket de vuelta
                            │
        Web Audio ──► altavoces + analizador
                            │
              VRM lip-sync 3D / avatar 2D reactivo
```

El servidor mantiene una sesión de Gemini por cliente WebSocket y actúa como proxy de audio, video, texto y transcripciones.

## Robustez y rendimiento

- **Sesión de Gemini**: compresión de contexto, reanudación con handle y reconexión automática (hasta 5 intentos) ante cierres inesperados. La clase continúa sin repetir el saludo.
- **Aislamiento**: una generación por conexión invalida callbacks de sesiones viejas; un `start` concurrente no deja sesiones huérfanas ni anula la actual.
- **WebSocket `/ws/live`**: solo ese path; origen del mismo host o de `APP_URL`; 2 MB por mensaje; 10 conexiones por defecto (configurable con `maxConnections`); ping/pong cada 30 s; un error de protocolo no tumba el proceso; rutas desconocidas responden 404.
- **Micrófono**: un único teardown en `session_closed`, error, cierre y desmontaje. Un socket reemplazado no apaga el micrófono de la sesión nueva y el `AudioContext` se desvincula antes de esperar su cierre.
- **UI**: métricas de audio publicadas a ~15 fps; sin renders en reposo; `LessonSidebar` memoizado; transcripción limitada a los últimos 300 mensajes.
- **Empaquetado**: TypeScript en `strict`, `clean` multiplataforma y sin dependencias muertas (`motion`, `autoprefixer`, `@types/katex`).

## Avatar 3D

Los avatares 3D tienen su propio modelo VRM en `public/avatars/`, asignado mediante `avatarModelUrl` en `src/data/personas.ts`:

| Persona | Modelo | Modelo Rocketbox | Licencia |
|---|---|---|---|
| Dra. Elena Vance | `elena.vrm` | Business Female 01 | MIT |
| Prof. Mateo Solís | `mateo.vrm` | Male Adult 16 | MIT |
| Profa. Clara Moreau | `clara.vrm` | Business Female 02 | MIT |
| Dr. Sebastián Thorne | `sebastian.vrm` | Business Male 03 | MIT |

Los modelos comparten el mismo pipeline de carga, animación y lip-sync. Deben incluir las expresiones `aa`, `ih`, `ou`, `ee`, `oh` y `blink` (o sus equivalentes VRM 0.x: `a`, `i`, `u`, `e`, `o`). La procedencia y licencias están documentadas en [public/avatars/README.md](./public/avatars/README.md).

El renderer aplica iluminación de estudio por IBL, sombras suaves, tone mapping ACES y oclusión ambiental GTAO para dar profundidad a piel, ropa y rasgos faciales.

El lip-sync usa AudioWorklet, por lo que necesita **localhost o HTTPS**.

### Avatar 2D

La persona **Edwin Quintero** usa `public/avatars/edwin.webp`, asignada mediante `avatarImageUrl`. `TutorAvatarImage` la renderiza con respiración, escala reactiva al nivel de voz y del micrófono, brillo del color de acento y barrido al observar. No tiene visemas ni huesos, así que no hace lip-sync facial ni gira la cabeza; para eso hace falta un VRM.

## Estructura

```text
src/
  components/    UI, escenario, avatares 3D/2D, sidebar
  hooks/         sesión en vivo, micrófono, video, audio
  data/          personas, voces, temas
  types/         tipos compartidos
  utils/         audio, Web Audio y transcripción
server.ts        Entrypoint de Express, WebSocket y Gemini Live
server/          Configuración de lección y protocolo testeables
tests/           Pruebas unitarias e integración con Vitest
public/avatars/  modelos VRM, retrato 2D y licencias
ROADMAP.md       Trabajo pendiente y decisiones abiertas
```

## Notas

- `.env` no se versiona.
- `dist/` y `node_modules/` son artefactos generados.
- Los tests no consumen cuota de Gemini.
- La transcripción conserva los últimos 300 mensajes para acotar memoria.
- El canal `/ws/live` solo acepta orígenes del mismo host o de `APP_URL`, limita los mensajes a 2 MB y a 10 conexiones simultáneas, y descarta clientes inactivos con ping/pong.
- Para desplegar, configura `GEMINI_API_KEY` en el proveedor y sirve el build con `npm start`.

## Roadmap

El trabajo pendiente y las decisiones abiertas están en [ROADMAP.md](./ROADMAP.md). Resumen:

- **Avatar de Edwin**: VRM de calidad o vídeo fotorrealista con LiveAvatar.
- **Seguridad**: autenticación, TLS, cuotas por usuario y observabilidad.
- **Sesión Gemini**: `GoAway`, resumption transparente y prueba E2E real.
- **Rendimiento**: compresión de VRM, peso de assets y calidad adaptativa.
- **Deuda menor**: endpoints/código sin uso y clasificación de dependencias.

## Licencia

Este proyecto se distribuye bajo la licencia MIT. Consulta [LICENSE](./LICENSE).

Los modelos VRM de `public/avatars/` son Microsoft Rocketbox bajo licencia MIT. La atribución está en [public/avatars/README.md](./public/avatars/README.md) y el texto de la licencia en [public/avatars/Rocketbox-LICENSE.md](./public/avatars/Rocketbox-LICENSE.md). El retrato 2D `edwin.webp` es una imagen aportada por el propietario del proyecto.
