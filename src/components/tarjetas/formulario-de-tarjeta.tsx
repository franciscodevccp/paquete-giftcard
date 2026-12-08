'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { useForm, type UseFormReturn } from 'react-hook-form';
import { toast } from 'sonner';
import type { z } from 'zod';

import { aplicarErroresDeCampos } from '@/components/comunes/errores-de-campos';
import { BotonEnviar, CampoSeleccion, CampoTexto } from '@/components/comunes/formulario';
import { esquemaDeDatosDeTarjeta, esquemaDeTarjetaNueva, type TarjetaNueva } from '@/lib/tarjetas';
import { editarTarjeta, registrarTarjeta } from '@/server/acciones/tarjetas';
import type {
  OpcionDeCatalogoDeAdquisicion,
  OpcionesDelRegistro,
} from '@/server/consultas/catalogos-de-adquisicion';
import type { EdicionDeTarjetaEnPantalla } from '@/server/consultas/tarjetas';

import { DialogoDeOrigen, DialogoDeProveedor } from './dialogos-de-catalogos';

type Datos = z.input<typeof esquemaDeTarjetaNueva>;
type DatosDelRegistro = z.input<typeof esquemaDeDatosDeTarjeta>;
type DatosLeidos = z.output<typeof esquemaDeDatosDeTarjeta>;

const CAMPOS_DEL_REGISTRO = [
  'identificador',
  'proveedorId',
  'origenId',
  'montoInicial',
  'imputacionId',
  'cuentaContableId',
  'fechaAdquisicion',
  'fechaVencimiento',
] as const;

const CAMPOS = [...CAMPOS_DEL_REGISTRO, 'unidadCustodiaId'] as const;

type OpcionesDeLosDatos = {
  proveedores: readonly OpcionDeCatalogoDeAdquisicion[];
  origenes: readonly OpcionDeCatalogoDeAdquisicion[];
  imputaciones: readonly OpcionDeCatalogoDeAdquisicion[];
  cuentas: readonly OpcionDeCatalogoDeAdquisicion[];
};

/** La unidad principal del usuario si registra tarjetas en ella; si tiene una sola, esa. */
function unidadPropuesta(unidades: OpcionesDelRegistro['unidades']): string {
  const principal = unidades.find((unidad) => unidad.esLaPrincipal);
  if (principal) return principal.valor;
  return unidades.length === 1 ? (unidades[0]?.valor ?? '') : '';
}

/**
 * Los datos del registro de una tarjeta (C.1, C.3 a C.7), comunes al registro y a «Editar». No hay
 * campo para la clave, el PIN ni el código de canje (RN-17). Con `crearCatalogos`, proveedores y
 * orígenes se pueden crear en el momento.
 */
function CamposDelRegistro({
  formulario,
  opciones,
  crearCatalogos,
}: {
  formulario: UseFormReturn<DatosDelRegistro>;
  opciones: OpcionesDeLosDatos;
  crearCatalogos: boolean;
}) {
  const [proveedores, setProveedores] = useState(opciones.proveedores);
  const [origenes, setOrigenes] = useState(opciones.origenes);
  return (
    <>
      <CampoTexto
        control={formulario.control}
        nombre="identificador"
        etiqueta="Identificador de la tarjeta"
        descripcion="Número de serie o código del emisor. Nunca escriba la clave, el PIN ni el código de canje."
        autoComplete="off"
      />
      <div className="space-y-2">
        <CampoSeleccion
          control={formulario.control}
          nombre="proveedorId"
          etiqueta="Proveedor"
          opciones={proveedores}
          textoVacio={
            proveedores.length > 0 || !crearCatalogos
              ? 'Seleccione'
              : 'No hay proveedores: cree uno'
          }
        />
        {crearCatalogos && (
          <DialogoDeProveedor
            alCrear={(opcion) => {
              setProveedores((actuales) => [...actuales, opcion]);
              formulario.setValue('proveedorId', opcion.valor, {
                shouldDirty: true,
                shouldValidate: true,
              });
            }}
          />
        )}
      </div>
      <div className="space-y-2">
        <CampoSeleccion
          control={formulario.control}
          nombre="origenId"
          etiqueta="Origen de la adquisición"
          descripcion="Orden de compra, convenio o proyecto."
          opciones={origenes}
          textoVacio={
            origenes.length > 0 || !crearCatalogos ? 'Seleccione' : 'No hay orígenes: cree uno'
          }
        />
        {crearCatalogos && (
          <DialogoDeOrigen
            proveedores={proveedores}
            alCrear={(opcion) => {
              setOrigenes((actuales) => [...actuales, opcion]);
              formulario.setValue('origenId', opcion.valor, {
                shouldDirty: true,
                shouldValidate: true,
              });
            }}
          />
        )}
      </div>
      <CampoTexto
        control={formulario.control}
        nombre="montoInicial"
        etiqueta="Monto asignado"
        descripcion="En pesos, sin decimales: por ejemplo 50.000."
        modoDeEntrada="numeric"
        autoComplete="off"
      />
      <CampoSeleccion
        control={formulario.control}
        nombre="imputacionId"
        etiqueta="Imputación presupuestaria"
        descripcion="Subtítulo, ítem y asignación."
        opciones={opciones.imputaciones}
      />
      <CampoSeleccion
        control={formulario.control}
        nombre="cuentaContableId"
        etiqueta="Cuenta contable"
        opciones={opciones.cuentas}
      />
      <div className="grid gap-5 sm:grid-cols-2">
        <CampoTexto
          control={formulario.control}
          nombre="fechaAdquisicion"
          etiqueta="Fecha de adquisición"
          tipo="date"
        />
        <CampoTexto
          control={formulario.control}
          nombre="fechaVencimiento"
          etiqueta="Fecha de vencimiento (opcional)"
          tipo="date"
        />
      </div>
    </>
  );
}

/**
 * Registro individual de una tarjeta (C.1, C.3 a C.7). Después de registrar, lleva a la ficha de la
 * tarjeta (desde T2.4).
 */
export function FormularioDeTarjeta({ opciones }: { opciones: OpcionesDelRegistro }) {
  const router = useRouter();
  const formulario = useForm<Datos, unknown, TarjetaNueva>({
    resolver: zodResolver(esquemaDeTarjetaNueva),
    defaultValues: {
      identificador: '',
      proveedorId: '',
      origenId: '',
      montoInicial: '',
      imputacionId: '',
      cuentaContableId: '',
      fechaAdquisicion: '',
      fechaVencimiento: '',
      unidadCustodiaId: unidadPropuesta(opciones.unidades),
    },
  });

  const enviar = formulario.handleSubmit(async (datos) => {
    const resultado = await registrarTarjeta(datos);
    if (!resultado.ok) {
      aplicarErroresDeCampos(formulario, resultado.error, CAMPOS);
      return;
    }
    toast.success(`Se registró la tarjeta ${resultado.datos.identificador}.`);
    router.push(`/tarjetas/${resultado.datos.id}`);
  });

  return (
    <form onSubmit={(evento) => void enviar(evento)} noValidate className="max-w-2xl space-y-5">
      <CamposDelRegistro
        // Los datos del registro son los mismos campos, sin la unidad.
        formulario={formulario as unknown as UseFormReturn<DatosDelRegistro>}
        opciones={opciones}
        crearCatalogos
      />
      <CampoSeleccion
        control={formulario.control}
        nombre="unidadCustodiaId"
        etiqueta="Unidad que custodia"
        descripcion="La tarjeta queda en custodia de esta unidad."
        opciones={opciones.unidades}
      />
      <BotonEnviar enviando={formulario.formState.isSubmitting} textoEnviando="Registrando…">
        Registrar tarjeta
      </BotonEnviar>
    </form>
  );
}

/**
 * «Editar» (C.5): corrige los datos del registro de una tarjeta que nunca fue asignada. La unidad que
 * custodia no se edita: cambia con el traspaso de custodia. Al guardar, vuelve a la ficha.
 */
export function FormularioDeEdicion({
  tarjeta,
  opciones,
}: {
  tarjeta: EdicionDeTarjetaEnPantalla['tarjeta'];
  opciones: EdicionDeTarjetaEnPantalla['opciones'];
}) {
  const router = useRouter();
  const formulario = useForm<DatosDelRegistro, unknown, DatosLeidos>({
    resolver: zodResolver(esquemaDeDatosDeTarjeta),
    defaultValues: tarjeta.valores,
  });

  const enviar = formulario.handleSubmit(async (datos) => {
    const resultado = await editarTarjeta({
      ...datos,
      tarjetaId: tarjeta.id,
      version: tarjeta.version,
    });
    if (!resultado.ok) {
      aplicarErroresDeCampos(formulario, resultado.error, CAMPOS_DEL_REGISTRO);
      return;
    }
    toast.success(`Se guardaron los cambios de la tarjeta ${datos.identificador}.`);
    router.push(`/tarjetas/${tarjeta.id}`);
  });

  return (
    <form onSubmit={(evento) => void enviar(evento)} noValidate className="max-w-2xl space-y-5">
      <CamposDelRegistro formulario={formulario} opciones={opciones} crearCatalogos={false} />
      <BotonEnviar enviando={formulario.formState.isSubmitting} textoEnviando="Guardando…">
        Guardar cambios
      </BotonEnviar>
    </form>
  );
}
