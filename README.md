# Aula Viva

Tutor virtual multimodal en tiempo real: voz, cámara y pantalla con Gemini Live, avatares 3D con lip-sync y transcripción de LaTeX y código.

El estudiante habla o escribe; Gemini Live responde con audio, mientras el avatar mueve la boca, parpadea y reacciona. La transcripción muestra las fórmulas en LaTeX y el código formateado.

![](https://rpatechnologies.es/wp-content/uploads/2025/02/55c9c927-36d9-4963-afef-676a2324b711.webp)

## Funcionalidades

- Conversación por voz con Gemini Live y corte natural de turno.
- Cámara web y pantalla compartida como entrada visual.
- Capturas HD bajo demanda.
- Transcripción en vivo con LaTeX y bloques de código.
- Avatar 3D VRM con lip-sync por MFCC, parpadeo, mirada y movimiento de cabeza.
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

- Node.js 22.12 o superior (recomendado 24 LTS o 26)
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
| `APP_URL` | No | URL pública de la app en despliegues |

## Scripts

| Comando | Uso |
|---|---|
| `npm run dev` | Servidor de desarrollo con Vite |
| `npm run build` | Build de producción en `dist/` |
| `npm start` | Servir el build de producción |
| `npm run lint` | Typecheck con TypeScript |
| `npm test` | Ejecuta la suite completa una vez |
| `npm run test:watch` | Suite en modo watch |

## Tests

La suite no llama a Gemini: el servidor se crea con un cliente falso y la UI con el hook mockeado. No necesitas `GEMINI_API_KEY` para ejecutarla.

```bash
npm test
npm run test:watch
```

Cubre:

- Unidades de audio (RMS, PCM16), configuración de lección, mapeo de eventos de Gemini, transcripción y datos de personas.
- Integración WebSocket real con puerto efímero: `start`, audio, video, snapshot, texto, actualización de contexto, `stop`, errores y cierre de sesión.
- Integración de UI con jsdom: inicio/fin de clase, pestañas, composer de texto, controles de cámara/pantalla/micrófono/pausa/snapshot y banner de error.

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
                    VRM lip-sync 3D
```

El servidor mantiene una sesión de Gemini por cliente WebSocket y actúa como proxy de audio, video, texto y transcripciones.

## Avatar 3D

Cada persona tiene su propio modelo VRM en `public/avatars/`, asignado mediante `avatarModelUrl` en `src/data/personas.ts`:

| Persona | Modelo | Modelo Rocketbox | Licencia |
|---|---|---|---|
| Dra. Elena Vance | `elena.vrm` | Business Female 01 | MIT |
| Prof. Mateo Solís | `mateo.vrm` | Male Adult 16 | MIT |
| Profa. Clara Moreau | `clara.vrm` | Business Female 02 | MIT |
| Dr. Sebastián Thorne | `sebastian.vrm` | Business Male 03 | MIT |

Los modelos comparten el mismo pipeline de carga, animación y lip-sync. Deben incluir las expresiones `aa`, `ih`, `ou`, `ee`, `oh` y `blink` (o sus equivalentes VRM 0.x: `a`, `i`, `u`, `e`, `o`). La procedencia y licencias están documentadas en [public/avatars/README.md](./public/avatars/README.md).

El renderer aplica iluminación de estudio por IBL, sombras suaves, tone mapping ACES y oclusión ambiental GTAO para dar profundidad a piel, ropa y rasgos faciales.

El lip-sync usa AudioWorklet, por lo que necesita **localhost o HTTPS**.

## Estructura

```text
src/
  components/    UI, escenario, avatar 3D, sidebar
  hooks/         sesión en vivo, micrófono, video, audio
  data/          personas, voces, temas
  types/         tipos compartidos
  utils/         audio, Web Audio y transcripción
server.ts        Entrypoint de Express, WebSocket y Gemini Live
server/          Configuración de lección y protocolo testeables
tests/           Pruebas unitarias e integración con Vitest
public/avatars/  modelo VRM y su licencia
```

## Notas

- `.env` no se versiona.
- `dist/` y `node_modules/` son artefactos generados.
- Los tests no consumen cuota de Gemini.
- Para desplegar, configura `GEMINI_API_KEY` en el proveedor y sirve el build con `npm start`.

## Licencia

Este proyecto se distribuye bajo la licencia MIT. Consulta [LICENSE](./LICENSE).

Los avatares de `public/avatars/` son modelos Microsoft Rocketbox bajo licencia MIT. La atribución está en [public/avatars/README.md](./public/avatars/README.md) y el texto de la licencia en [public/avatars/Rocketbox-LICENSE.md](./public/avatars/Rocketbox-LICENSE.md).
