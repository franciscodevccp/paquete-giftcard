-- Comprobante de rendición enviada (T4.4; RN-48, O.4). El valor nuevo va en su propia migración:
-- PostgreSQL no deja usarlo en la misma transacción que lo agrega, y la migración siguiente lo usa en
-- el CHECK `documento_plantilla_de_su_registro`.

-- AlterEnum
ALTER TYPE "PlantillaDocumento" ADD VALUE 'COMPROBANTE_RENDICION';
