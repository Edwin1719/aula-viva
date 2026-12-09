# Roadmap — Aula Viva

> Estado: 2026-12-09 · Base: commit `ed5380b`
> Este archivo reúne el trabajo pendiente y las decisiones abiertas. Lo ya hecho está al final para no repetirlo.

## Prioridades

- **P0**: bloquea una demo pública o la calidad del producto.
- **P1**: necesario para producción o para cerrar la experiencia.
- **P2**: deuda técnica o mejora incremental.

## Resumen

| Prioridad | Área | Estado |
|---|---|---|
| P0 | Avatar de Edwin (VRM o vídeo) | Pendiente de decisión |
| P0 | Autenticación y despliegue seguro | Pendiente |
| P1 | Sesión Gemini: `GoAway`, resumption transparente y E2E real | Pendiente |
| P1 | Rendimiento y peso de assets | Pendiente |
| P1 | Tests E2E de navegador y VRM 1.0 | Pendiente |
| P2 | Limpieza de código y DX | Pendiente |
| P2 | Documentación y licencias | Parcial |

## P0 — Avatar de Edwin

- [ ] **Elegir ruta**: VRM 3D o vídeo fotorrealista.
  - **VRM**: Avaturn (reconstrucción realista desde foto; GLB gratuito vía SDK/Discord) → Riggle (VRM 1.0 con `aa/ih/ee/oh/ou` y `blink`; primer modelo gratis) → `public/avatars/edwin.vrm`.
  - **VRM por encargo**: si la calidad automática no alcanza; es la única vía para un 3D realista de alta calidad dentro de la app.
  - **Vídeo**: LiveAvatar (HeyGen) LITE + conector Gemini. Image avatar desde foto (16:9 o 9:16, lado corto ≥1080), slot custom y plan Essential ($99/mes; 10 min gratis con avatares stock). No reutiliza avatares de HeyGen Studio.
  - **Descartado**: conversores PNG→3DS/RVM/GLB. El intento produjo un plano texturizado (1 mesh, 0 skins, 0 morphs, sin extensión VRM), no un avatar.
- [ ] **Integrar el VRM**:
  - Asignar `avatarModelUrl` en `src/data/personas.ts`; el 3D tiene prioridad sobre `avatarImageUrl`.
  - Verificar humanoid (>20 huesos), expresiones `aa/ih/ou/ee/oh` o `a/i/u/e/o`, `blink` y look-at.
  - Ajustar encuadre/escala y probar el lip-sync con audio real.
  - Adaptar `tests/avatar-assets.test.ts` para aceptar VRM 1.0 y autores/licencias distintos de Rocketbox.
- [ ] **Si se elige LiveAvatar**:
  - Hacer un spike en sandbox (avatar stock, sin créditos) y medir latencia/calidad.
  - Decidir entre conector Gemini (simple; LiveAvatar ejecuta la conversación) y agente propio (LiveKit + puente de audio; conserva la lógica de Aula Viva).
  - Añadir capa de vídeo, estados, fallback a 2D/VRM y control de coste por minuto.
- [ ] **Documentar la decisión** y los límites del avatar 2D (sin visemas, parpadeo ni giro 3D).

## P0 — Seguridad y despliegue

- [ ] **Autenticación/sesión** para la app y `/ws/live`. El chequeo de `Origin` es CSRF, no autenticación.
- [ ] **TLS y reverse proxy**; headers de seguridad y CORS explícito.
- [ ] **Cuotas y rate limiting** por IP/usuario; límite de sesiones Gemini concurrentes y protección del coste.
- [ ] **`/api/voices`**: eliminarlo o protegerlo; hoy no tiene consumidor y consume cuota.
- [ ] **Observabilidad**: logs estructurados, métricas, health/readiness y apagado ordenado (cerrar WS y sesiones Gemini en SIGTERM).
- [ ] **Proxy/Host**: validar `APP_URL`, `Host` y `Origin` detrás de un proxy; no confiar en cabeceras del cliente.
- [ ] **Secretos**: revisar que `.env` y tokens no se registren ni se sirvan.

## P1 — Sesión Gemini y tiempo real

- [ ] Manejar **`GoAway`** de forma proactiva en lugar de esperar el cierre.
- [ ] Activar **`sessionResumption.transparent`** y bufferizar audio durante el hueco de reconexión para no perder habla.
- [ ] Prueba **E2E controlada** contra Gemini: `start`, audio, interrupción, reconexión y `stop`; comprobar que no se pierde contexto ni se duplica el saludo.
- [ ] Verificar los límites reales de sesión (audio/vídeo, conexión de ~10 min) y la reconexión con handle.
- [ ] Persistencia opcional de transcripción/configuración entre recargas.

## P1 — Rendimiento y assets

- [ ] Comprimir los VRM (Draco/Meshopt, KTX2, LOD); objetivo <10 MB por avatar.
- [ ] Reducir o dividir el chunk de Three.js (~875 kB) y evaluar carga bajo demanda.
- [ ] Mover `Edwin.png` (2.2 MB) fuera de `public/`; la app usa `edwin.webp` (91 kB) y el PNG se copia a `dist` sin usarse.
- [ ] Calidad adaptativa en GPUs bajas: GTAO, pixel ratio y fallback si WebGL falla.
- [ ] Medir con profiling real el render de `TutorStage` a ~15 fps; virtualizar la transcripción si crece.
- [ ] Limitar snapshots en memoria (data URLs) o usar `ObjectURL` con liberación.
- [ ] Migrar la captura de micrófono de `ScriptProcessorNode` (deprecado) a **AudioWorklet**.
- [ ] Decidir si cámara/pantalla deben apagarse al terminar la sesión; hoy la vista previa sigue activa.

## P1/P2 — Tests y verificación

- [ ] Test de assets para **VRM 1.0** (Riggle) y autores/licencias distintos de Rocketbox.
- [ ] E2E de navegador para selección de avatar 2D/3D y estados visuales.
- [ ] Tests de auth/rate limit cuando existan.
- [ ] Smoke de `npm start` en CI y de `npm ci --omit=dev`.
- [ ] Prueba manual de lip-sync, parpadeo y mirada con un VRM real.
- [ ] Prueba de reconexión real de Gemini (10 min) sin perder audio.

## P2 — Calidad de código y DX

- [ ] Eliminar código sin uso: `getAudioContext()`, `allowJs`, `experimentalDecorators` y el alias `@/*` si sigue sin usarse.
- [ ] Valorar eliminar `express.json()` si no hay endpoints con body.
- [ ] Añadir `engines: { "node": ">=24" }` y alinear README/CI.
- [ ] Exponer por entorno `GEMINI_LIVE_MODEL` y `MAX_CONNECTIONS` (hoy constantes/opción de código).
- [ ] Revisar clasificación de dependencias (build tools y `@types` en `devDependencies`).
- [ ] Evaluar `npm start` como smoke de CI y un Dockerfile/reverse-proxy de ejemplo.
- [ ] Accesibilidad: `aria-live` en subtítulos/transcripción, etiquetas de vídeo y `prefers-reduced-motion` completo.
- [ ] Eliminar el aviso de Vite por `__dirname` (`import.meta.dirname`) y el copy plugin de `src/assets` vacío.

## P2 — Documentación y licencias

- [ ] Documentar la decisión final del avatar y los términos de Avaturn/Riggle/LiveAvatar.
- [ ] Revisar la licencia del retrato 2D y de cualquier VRM añadido; rellenar los campos de licencia del VRM.
- [ ] Mantener README y ROADMAP sincronizados con cada entrega.

## Decisiones abiertas

- **VRM vs vídeo**: VRM es barato y se integra en la app actual; vídeo es fotorrealista pero exige LiveAvatar, $99/mes y una capa de vídeo/WebRTC.
- **Presupuesto**: pago único ($7.99–$100) vs suscripción ($99/mes).
- **Fidelidad**: clon fotorrealista vs avatar estilizado/realista aceptable.
- **Autenticación**: login propio, token de acceso compartido o proxy con auth.

## Riesgos

- Exponer la app sin autenticación permite consumir la API key de Gemini.
- Los VRM de 6–16 MB y GTAO pueden ir mal en equipos modestos.
- Dependencia de servicios externos para el avatar y sus licencias.
- Reconectar sin buffer puede perder audio durante el hueco.
- La suite no cubre una sesión real de Gemini ni el lip-sync con audio real.

## Hecho recientemente (base `ed5380b`)

- [x] Sesiones Gemini: compresión de contexto, reanudación con handle, reconexión y guardas de generación.
- [x] WebSocket: origen, 2 MB, límite de conexiones, ping/pong, errores por socket y 404.
- [x] Micrófono: teardown único y protección contra sockets/AudioContext reemplazados.
- [x] Rendimiento: métricas a ~15 fps, sin renders en reposo, sidebar memoizado y tope de 300 mensajes.
- [x] Avatar 2D de Edwin con WebP optimizado y persona propia.
- [x] TypeScript `strict`, `clean` multiplataforma y eliminación de dependencias muertas.
- [x] 70 tests, build de producción y push a `main`.
