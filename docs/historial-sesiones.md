# Historial de sesiones

Entradas de la bitácora de sesiones que salieron de `PROGRESO.md`, que conserva solo las cinco últimas. La más reciente arriba, con el mismo formato.

### 2026-12-01 · T0.1 a T1.1
- Hecho: repositorio y herramientas, base de datos con Docker, estructura visual, piezas transversales, DEMO publicada en https://demo-giftcard.aeroconce.cl, proceso de trabajos con pg-boss, cuya tarea de ejemplo corre cada 15 minutos en la DEMO, inicio de sesión con Better Auth y contraseñas con recuperación de acceso (estas dos, todavía no desplegadas).
- Verificación: `pnpm verificar` con 101 pruebas. Pruebas de extremo a extremo en tres perfiles: 46 en local; contra la DEMO, 27 al desplegar T0.6. Ensayo de despliegue fallido con vuelta atrás automática en 20 s. En la DEMO, `sistema.latido` dejó su fila de las 23:00 (hora de Chile).
- Pendiente: T0.5 a medias, falta el monitor externo (persona). Crear el `.env` local desde `.env.example` (persona). Los commits de T0.6, T1.1 y T1.2 no están en GitHub.
- Siguiente paso: T1.3.
