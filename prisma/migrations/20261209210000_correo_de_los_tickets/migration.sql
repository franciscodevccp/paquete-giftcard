-- Correos de los tickets (K.2, O.14): el aviso de cada cambio de un ticket pasa por la bandeja de
-- salida de T7.3, como todo correo de la plataforma, con su propia plantilla. Así aparece en
-- «Correos enviados», se reintenta con la tarea correo.enviar y respeta los límites de la DEMO.
-- No lleva alerta (CHECK correo_enviado_alerta_segun_plantilla) y guarda su contenido para reintentarlo
-- (correo_enviado_contenido_segun_plantilla), como los demás correos salvo la recuperación de acceso.
ALTER TYPE "PlantillaCorreo" ADD VALUE 'CAMBIO_DE_TICKET';
