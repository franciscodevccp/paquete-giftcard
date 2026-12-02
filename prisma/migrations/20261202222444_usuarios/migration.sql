-- Administración de usuarios (T1.5): cargo, unidad principal, cuenta de demostración y versión
-- (docs/04-modelo-de-datos.md, «Campos adicionales de `user`»).

-- AlterTable
ALTER TABLE "user" ADD COLUMN     "cargo" TEXT,
ADD COLUMN     "esCuentaDemo" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "unidadPrincipalId" UUID,
ADD COLUMN     "version" INTEGER NOT NULL DEFAULT 0;

-- Los usuarios creados antes de esta tarea quedan en la Dirección Nacional. En una base sin usuarios
-- no cambia nada; si hubiera usuarios sin la Dirección Nacional, el paso siguiente falla y lo avisa.
UPDATE "user"
SET "unidadPrincipalId" = (SELECT "id" FROM "unidad_organizacional" WHERE "tipo" = 'NACIONAL')
WHERE "unidadPrincipalId" IS NULL;

ALTER TABLE "user" ALTER COLUMN "unidadPrincipalId" SET NOT NULL;

-- CreateIndex
CREATE INDEX "user_unidadPrincipalId_idx" ON "user"("unidadPrincipalId");

-- AddForeignKey
ALTER TABLE "user" ADD CONSTRAINT "user_unidadPrincipalId_fkey" FOREIGN KEY ("unidadPrincipalId") REFERENCES "unidad_organizacional"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
