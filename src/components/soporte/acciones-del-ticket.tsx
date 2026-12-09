'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import { useRouter } from 'next/navigation';
import { useState, type ReactNode } from 'react';
import {
  useForm,
  type Control,
  type DefaultValues,
  type FieldValues,
  type Path,
} from 'react-hook-form';
import { toast } from 'sonner';
import type { z } from 'zod';

import { DialogoConFormulario } from '@/components/comunes/dialogo-con-formulario';
import { DialogoConfirmacion } from '@/components/comunes/dialogo-confirmacion';
import { aplicarErroresDeCampos } from '@/components/comunes/errores-de-campos';
import { CampoAreaDeTexto, CampoSeleccion } from '@/components/comunes/formulario';
import { Button } from '@/components/ui/button';
import {
  esquemaDeAsignacionDeTicket,
  esquemaDeComentario,
  esquemaDeReapertura,
  esquemaDeReclasificacion,
  esquemaDeResolucion,
  esquemaDeRespuesta,
  LARGO_MAXIMO_DEL_TEXTO,
  NIVELES,
  NIVELES_DE_TICKET,
  type AccionDeTicket,
  type NivelDeTicket,
} from '@/lib/tickets';
import { LARGO_MAXIMO_DE_MOTIVO } from '@/lib/validaciones';
import {
  asignarTicket,
  cerrarTicket,
  comentarTicket,
  reabrirTicket,
  reclasificarTicket,
  resolverTicket,
  responderTicket,
} from '@/server/acciones/soporte';
import type { ResultadoDeAccion } from '@/server/errores';
import type { CambioDeTicket } from '@/server/servicios/tickets';

type Opcion = { valor: string; etiqueta: string };

/** Lo que las acciones necesitan del ticket: el envío agrega su identificador y su versión. */
export type TicketParaAcciones = {
  id: string;
  folio: string;
  version: number;
  estado: string;
  nivel: NivelDeTicket;
  responsable: string | null;
};

/* Cada diálogo valida solo sus campos. El ticket y su versión los agrega el envío. */
const COMENTARIO = esquemaDeComentario.omit({ ticketId: true });
const RESPUESTA = esquemaDeRespuesta.omit({ ticketId: true });
const ASIGNACION = esquemaDeAsignacionDeTicket.omit({ ticketId: true, version: true });
const RECLASIFICACION = esquemaDeReclasificacion.omit({ ticketId: true, version: true });
const RESOLUCION = esquemaDeResolucion.omit({ ticketId: true, version: true });
const REAPERTURA = esquemaDeReapertura.omit({ ticketId: true, version: true });

/**
 * Un diálogo de acción del ticket: su formulario con el esquema de la acción, el envío, el mensaje
 * del resultado y la página leída de nuevo.
 */
function DialogoDeAccion<E extends FieldValues, S extends FieldValues>({
  esquema,
  vacio,
  campos,
  enviarAccion,
  exito,
  boton,
  titulo,
  descripcion,
  textoEnviar,
  textoEnviando,
  children,
}: {
  esquema: z.ZodType<S, E>;
  vacio: DefaultValues<E>;
  campos: readonly Path<E>[];
  enviarAccion: (datos: S) => Promise<ResultadoDeAccion<CambioDeTicket>>;
  exito: (folio: string) => string;
  boton: string;
  titulo: string;
  descripcion: string;
  textoEnviar: string;
  textoEnviando: string;
  children: (control: Control<E, unknown, S>) => ReactNode;
}) {
  const router = useRouter();
  const [abierto, setAbierto] = useState(false);
  const datos = useForm<E, unknown, S>({ resolver: zodResolver(esquema), defaultValues: vacio });
  const enviando = datos.formState.isSubmitting;

  const enviar = datos.handleSubmit(async (valores) => {
    const resultado = await enviarAccion(valores);
    if (!resultado.ok) {
      aplicarErroresDeCampos(datos, resultado.error, campos);
      return;
    }
    toast.success(exito(resultado.datos.folio));
    setAbierto(false);
    datos.reset(vacio);
    router.refresh();
  });

  return (
    <DialogoConFormulario
      boton={boton}
      titulo={titulo}
      descripcion={descripcion}
      abierto={abierto}
      cambiarApertura={(valor) => {
        if (enviando) return;
        setAbierto(valor);
        if (!valor) datos.reset(vacio);
      }}
      enviar={enviar}
      enviando={enviando}
      textoEnviar={textoEnviar}
      textoEnviando={textoEnviando}
    >
      {children(datos.control)}
    </DialogoConFormulario>
  );
}

/**
 * Acciones del detalle de un ticket (K.5 a K.7, K.9; RN-115, RN-119, RN-120), según el estado y
 * quién lo mira: quien lo registró lo comenta y lo reabre; soporte lo responde, lo asigna, lo
 * reclasifica, lo resuelve y lo cierra. El servidor revisa lo mismo al recibir cada una.
 */
export function AccionesDelTicket({
  ticket,
  acciones,
  responsables,
  estadosAlResponder,
}: {
  ticket: TicketParaAcciones;
  acciones: readonly AccionDeTicket[];
  responsables: readonly Opcion[];
  /** «En atención» y «En espera del usuario», con sus etiquetas vigentes. */
  estadosAlResponder: readonly Opcion[];
}) {
  const router = useRouter();
  const base = { ticketId: ticket.id };
  const conVersion = { ticketId: ticket.id, version: ticket.version };
  const sinResponsable = ticket.responsable === null;

  return (
    <>
      {acciones.includes('RESPONDER') && (
        <DialogoDeAccion
          esquema={RESPUESTA}
          vacio={{
            contenido: '',
            estado: ticket.estado === 'EN_ESPERA_USUARIO' ? 'EN_ESPERA_USUARIO' : 'EN_ATENCION',
          }}
          campos={['contenido', 'estado']}
          enviarAccion={(datos) => responderTicket({ ...datos, ...base })}
          exito={(folio) => `Se registró la respuesta al ticket ${folio}.`}
          boton="Responder"
          titulo={`Responder el ticket ${ticket.folio}`}
          descripcion={
            sinResponsable
              ? 'La respuesta queda en el historial de atención y se avisa por correo a quien registró el ticket. Usted queda como responsable.'
              : 'La respuesta queda en el historial de atención y se avisa por correo a quien registró el ticket y a su responsable.'
          }
          textoEnviar="Responder"
          textoEnviando="Respondiendo…"
        >
          {(control) => (
            <>
              <CampoAreaDeTexto
                control={control}
                nombre="contenido"
                etiqueta="Respuesta"
                largoMaximo={LARGO_MAXIMO_DEL_TEXTO}
              />
              <CampoSeleccion
                control={control}
                nombre="estado"
                etiqueta="Estado del ticket"
                descripcion="«En espera del usuario» si necesita algo de quien lo registró."
                opciones={estadosAlResponder}
              />
            </>
          )}
        </DialogoDeAccion>
      )}
      {acciones.includes('COMENTAR') && (
        <DialogoDeAccion
          esquema={COMENTARIO}
          vacio={{ contenido: '' }}
          campos={['contenido']}
          enviarAccion={(datos) => comentarTicket({ ...datos, ...base })}
          exito={(folio) => `Se agregó su comentario al ticket ${folio}.`}
          boton="Agregar comentario"
          titulo={`Agregar un comentario al ticket ${ticket.folio}`}
          descripcion={
            ticket.estado === 'EN_ESPERA_USUARIO'
              ? 'Soporte espera su respuesta: con su comentario, el ticket vuelve a «En atención».'
              : 'El comentario queda en el historial de atención y se avisa por correo a su responsable.'
          }
          textoEnviar="Agregar comentario"
          textoEnviando="Agregando…"
        >
          {(control) => (
            <CampoAreaDeTexto
              control={control}
              nombre="contenido"
              etiqueta="Comentario"
              descripcion="No escriba contraseñas, claves de tarjetas ni nombres o RUN de niños, niñas o adolescentes."
              largoMaximo={LARGO_MAXIMO_DEL_TEXTO}
            />
          )}
        </DialogoDeAccion>
      )}
      {acciones.includes('ASIGNAR') && (
        <DialogoDeAccion
          esquema={ASIGNACION}
          vacio={{ responsableId: '' }}
          campos={['responsableId']}
          enviarAccion={(datos) => asignarTicket({ ...datos, ...conVersion })}
          exito={(folio) => `Se asignó el responsable del ticket ${folio}.`}
          boton="Asignar responsable"
          titulo={`Asignar el responsable del ticket ${ticket.folio}`}
          descripcion={
            ticket.responsable
              ? `Hoy está a cargo de ${ticket.responsable}. La persona que elija queda a cargo del ticket.`
              : 'La persona que elija queda a cargo del ticket, que pasa a «En atención».'
          }
          textoEnviar="Asignar"
          textoEnviando="Asignando…"
        >
          {(control) => (
            <CampoSeleccion
              control={control}
              nombre="responsableId"
              etiqueta="Responsable"
              descripcion="Personas de soporte que atienden los tickets de esta unidad."
              opciones={responsables}
            />
          )}
        </DialogoDeAccion>
      )}
      {acciones.includes('RECLASIFICAR') && (
        <DialogoDeAccion
          esquema={RECLASIFICACION}
          vacio={{ motivo: '' }}
          campos={['nivel', 'motivo']}
          enviarAccion={(datos) => reclasificarTicket({ ...datos, ...conVersion })}
          exito={(folio) => `Se reclasificó el ticket ${folio}.`}
          boton="Reclasificar"
          titulo={`Reclasificar el ticket ${ticket.folio}`}
          descripcion={`Hoy es de nivel ${NIVELES[ticket.nivel].nombre}. El cambio y su motivo quedan en el historial de atención.`}
          textoEnviar="Reclasificar"
          textoEnviando="Reclasificando…"
        >
          {(control) => (
            <>
              <CampoSeleccion
                control={control}
                nombre="nivel"
                etiqueta="Nivel nuevo"
                opciones={NIVELES_DE_TICKET.filter((codigo) => codigo !== ticket.nivel).map(
                  (codigo) => ({ valor: codigo, etiqueta: NIVELES[codigo].nombre }),
                )}
              />
              <CampoAreaDeTexto
                control={control}
                nombre="motivo"
                etiqueta="Motivo"
                largoMaximo={LARGO_MAXIMO_DE_MOTIVO}
              />
            </>
          )}
        </DialogoDeAccion>
      )}
      {acciones.includes('RESOLVER') && (
        <DialogoDeAccion
          esquema={RESOLUCION}
          vacio={{ solucion: '' }}
          campos={['solucion']}
          enviarAccion={(datos) => resolverTicket({ ...datos, ...conVersion })}
          exito={(folio) => `Se resolvió el ticket ${folio}.`}
          boton="Resolver"
          titulo={`Resolver el ticket ${ticket.folio}`}
          descripcion={
            sinResponsable
              ? 'El ticket queda «Resuelto» y usted como su responsable. Quien lo registró puede reabrirlo si la solución no sirve.'
              : 'El ticket queda «Resuelto». Quien lo registró puede reabrirlo si la solución no sirve.'
          }
          textoEnviar="Resolver"
          textoEnviando="Resolviendo…"
        >
          {(control) => (
            <CampoAreaDeTexto
              control={control}
              nombre="solucion"
              etiqueta="Solución"
              largoMaximo={LARGO_MAXIMO_DEL_TEXTO}
            />
          )}
        </DialogoDeAccion>
      )}
      {acciones.includes('CERRAR') && (
        <DialogoConfirmacion
          titulo={`Cerrar el ticket ${ticket.folio}`}
          descripcion="El ticket queda «Cerrado» y ya no admite comentarios ni cambios. No se puede deshacer."
          textoConfirmar="Cerrar ticket"
          alConfirmar={async () => {
            const resultado = await cerrarTicket(conVersion);
            if (!resultado.ok) return resultado.error.mensaje;
            toast.success(`Se cerró el ticket ${resultado.datos.folio}.`);
            router.refresh();
          }}
        >
          <Button type="button" variant="outline" className="min-h-11 sm:min-h-9">
            Cerrar
          </Button>
        </DialogoConfirmacion>
      )}
      {acciones.includes('REABRIR') && (
        <DialogoDeAccion
          esquema={REAPERTURA}
          vacio={{ motivo: '' }}
          campos={['motivo']}
          enviarAccion={(datos) => reabrirTicket({ ...datos, ...conVersion })}
          exito={(folio) => `Se reabrió el ticket ${folio}.`}
          boton="Reabrir"
          titulo={`Reabrir el ticket ${ticket.folio}`}
          descripcion="Si la solución no resolvió el problema, el ticket vuelve a «En atención» con el mismo responsable."
          textoEnviar="Reabrir"
          textoEnviando="Reabriendo…"
        >
          {(control) => (
            <CampoAreaDeTexto
              control={control}
              nombre="motivo"
              etiqueta="Motivo"
              largoMaximo={LARGO_MAXIMO_DE_MOTIVO}
            />
          )}
        </DialogoDeAccion>
      )}
    </>
  );
}
