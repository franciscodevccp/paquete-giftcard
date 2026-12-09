import type { Metadata } from 'next';

import { VerificadorDeDocumentos } from '@/components/documentos/verificador-de-documentos';
import type { ParametrosDeBusqueda } from '@/lib/listados';
import { exigirPermisoEnPagina } from '@/server/sesion';

export const metadata: Metadata = { title: 'Verificar documento' };

/**
 * «Verificar documento» (O.4; docs/06-modulos-y-pantallas.md, sección 9): confirma con el código de
 * verificación si un documento lo emitió la plataforma y si su contenido es el mismo. El QR del PDF
 * abre esta pantalla con el código, y la verificación corre sola. Exige `documentos.ver`; el servicio
 * comprueba el alcance sobre el registro del documento.
 */
export default async function VerificarDocumento({
  searchParams,
}: {
  searchParams: Promise<ParametrosDeBusqueda>;
}) {
  await exigirPermisoEnPagina('documentos.ver');
  const { codigo } = await searchParams;

  return (
    <div className="space-y-6">
      <div className="space-y-1">
        <h1 className="text-2xl font-semibold">Verificar documento</h1>
        <p className="max-w-2xl text-muted-foreground">
          Escriba el código de verificación que aparece al pie del documento, o escanee su QR con el
          teléfono. La plataforma confirma si emitió el documento y si su contenido sigue siendo el
          mismo.
        </p>
      </div>
      <VerificadorDeDocumentos
        codigoInicial={typeof codigo === 'string' ? codigo.slice(0, 300) : ''}
      />
    </div>
  );
}
