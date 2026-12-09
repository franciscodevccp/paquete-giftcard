import type { Metadata } from 'next';

import { EnlaceDeRegreso } from '@/components/comunes/enlace-de-regreso';
import { FormularioDeTicket } from '@/components/soporte/formulario-de-ticket';
import { categoriasParaRegistrar, tamanoMaximoDeAdjuntos } from '@/server/consultas/tickets';
import { exigirPermisoEnPagina } from '@/server/sesion';

export const metadata: Metadata = { title: 'Registrar incidencia' };

/**
 * Registrar incidencia (K.4, K.9; RN-115): título, descripción, nivel propuesto con la definición de
 * cada nivel a la vista, categoría y adjuntos opcionales. El ticket queda «Abierto», en la unidad de
 * quien lo registra, y se abre su detalle.
 */
export default async function RegistrarIncidencia() {
  const usuario = await exigirPermisoEnPagina('soporte.crear_ticket');
  const [categorias, tamanoMaximoMb] = await Promise.all([
    categoriasParaRegistrar(usuario),
    tamanoMaximoDeAdjuntos(usuario),
  ]);

  return (
    <div className="space-y-6">
      <EnlaceDeRegreso href="/soporte">Volver a Soporte</EnlaceDeRegreso>
      <div className="space-y-1">
        <h1 className="text-2xl font-semibold">Registrar incidencia</h1>
        <p className="max-w-3xl text-muted-foreground">
          Describa el problema y proponga su nivel. Soporte lo atiende según el nivel y le avisa por
          correo cada cambio del ticket.
        </p>
      </div>
      <FormularioDeTicket categorias={categorias} tamanoMaximoMb={tamanoMaximoMb} />
    </div>
  );
}
