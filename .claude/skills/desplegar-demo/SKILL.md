---
name: desplegar-demo
description: Despliega la versión actual en el ambiente DEMO siguiendo el procedimiento documentado y comprueba que funciona. Solo se ejecuta cuando la persona lo pide.
disable-model-invocation: true
---

# Desplegar en la DEMO

La DEMO es parte de la oferta. Desde el 21/12/2026 debe estar siempre disponible: una DEMO caída equivale a un requisito sin acreditar.

## 1. Antes de desplegar

- La rama principal está limpia y al día.
- `pnpm verificar` pasa.
- `pnpm audit` no informa vulnerabilidades altas sin mitigar.
- Si hay migraciones nuevas, se revisó que ninguna borra datos.
- **Después del 21/12:** no despliegues sin que la persona confirme de forma expresa que es una corrección crítica y que se probó antes en otro ambiente.

Si algo de lo anterior no se cumple, detente e informa.

## 2. Despliega

- Sigue exactamente `docs/operacion/despliegue.md`. Usa el comando documentado.
- No improvises comandos en el servidor.
- No cambies a mano la configuración, los secretos ni la base de datos.
- No ejecutes comandos que borren datos o volúmenes.

## 3. Comprueba

- `/api/salud` responde correctamente.
- Las pruebas de extremo a extremo de ingreso pasan contra la dirección pública, con cada cuenta de demostración.
- Las pantallas de la fase recién cerrada abren y muestran datos.
- El monitor externo ve el servicio arriba.

## 4. Si algo falla

- Vuelve a la versión anterior con el procedimiento documentado.
- Comprueba de nuevo `/api/salud`.
- Informa qué falló, con el mensaje exacto.

## 5. Registra

En `PROGRESO.md`, actualiza «Último despliegue en la DEMO» con la fecha, la hora y el commit.

## 6. Informa

- Versión desplegada.
- Resultado de cada comprobación.
- Qué debería revisar una persona en la DEMO.
