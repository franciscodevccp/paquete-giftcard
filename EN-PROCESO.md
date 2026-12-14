# Trabajo en proceso

Foto de todo lo que se lleva al 14-12-2026 a las 14:48 (hora de Chile), subida a pedido de la persona **tal como estaba, sin terminar ni verificar**. Esta rama no se despliega ni se integra en `main`: cada carril termina su tarea en su copia y la verifica, y el carril 1 la integra en `main`, como siempre.

| Parte | Dónde está | Estado |
|---|---|---|
| Fases 0 a 4, hasta T4.4 | `main` | Terminado y verificado |
| T4.5 Estados, listado e historial de gastos (E.7, E.9) | `main` y esta rama | En proceso: sus pruebas nuevas pasan; falta `pnpm verificar` completo |
| Carril 2: protección de la DEMO (T14.2), correos de los tickets por la bandeja de salida (T10.1) y adjuntos de los tickets (K.4) | Esta rama | Terminado y verificado en su carril. Falta integrarlo en `main` y verificar la integración |
| Carril 5: repositorio de documentos con las rendiciones (T8.1) | Esta rama | Terminado y verificado en su carril. Falta integrarlo en `main` y verificar la integración |
| Carril 3: reportes H.5, H.8, H.9 y H.10 (T9.2) | Esta rama | En proceso: a medio escribir, todavía fuera del catálogo de reportes y sin pruebas |
| Carril 4: alertas con la rendición enviada (T7.1: F.6 e I.1) | Esta rama | En proceso: a medio escribir y sin pruebas |
| Carril 5: trazabilidad documental (T8.2, I.8) | Rama [`en-proceso-carril-5`](https://github.com/franciscodevccp/paquete-giftcard/tree/en-proceso-carril-5) | En proceso: ficha del documento, versiones nuevas y anulación, con su migración y sus pruebas escritas, sin verificar. Va en su propia rama porque choca con los adjuntos de los tickets del carril 2; el carril 5 lo resuelve al terminar la tarea |

Las integraciones de esta rama se hicieron sin correr las pruebas. Sus conflictos se resolvieron conservando lo de los dos lados.
