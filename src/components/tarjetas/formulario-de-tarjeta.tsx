'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import Link from 'next/link';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { toast } from 'sonner';
import type { z } from 'zod';

import { aplicarErroresDeCampos } from '@/components/comunes/errores-de-campos';
import { BotonEnviar, CampoSeleccion, CampoTexto } from '@/components/comunes/formulario';
import { esquemaDeTarjetaNueva, type TarjetaNueva } from '@/lib/tarjetas';
import { registrarTarjeta } from '@/server/acciones/tarjetas';
import type { OpcionesDelRegistro } from '@/server/consultas/catalogos-de-adquisicion';

import { DialogoDeOrigen, DialogoDeProveedor } from './dialogos-de-catalogos';

type Datos = z.input<typeof esquemaDeTarjetaNueva>;

const CAMPOS = [
  'identificador',
  'proveedorId',
  'origenId',
  'montoInicial',
  'imputacionId',
  'cuentaContableId',
  'fechaAdquisicion',
  'fechaVencimiento',
  'unidadCustodiaId',
] as const;

/** La unidad principal del usuario si registra tarjetas en ella; si tiene una sola, esa. */
function unidadPropuesta(unidades: OpcionesDelRegistro['unidades']): string {
  const principal = unidades.find((unidad) => unidad.esLaPrincipal);
  if (principal) return principal.valor;
  return unidades.length === 1 ? (unidades[0]?.valor ?? '') : '';
}

/**
 * Registro individual de una tarjeta (C.1, C.3 a C.7). No tiene campo para la clave, el PIN ni el
 * código de canje (RN-17). Después de registrar, queda listo para otra tarjeta: borra el
 * identificador y conserva los demás datos, que suelen repetirse en las tarjetas de una misma compra.
 */
export function FormularioDeTarjeta({ opciones }: { opciones: OpcionesDelRegistro }) {
  const [proveedores, setProveedores] = useState(opciones.proveedores);
  const [origenes, setOrigenes] = useState(opciones.origenes);
  const [registrada, setRegistrada] = useState<{ id: string; identificador: string } | null>(null);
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
    setRegistrada(null);
    const resultado = await registrarTarjeta(datos);
    if (!resultado.ok) {
      aplicarErroresDeCampos(formulario, resultado.error, CAMPOS);
      return;
    }
    toast.success(`Se registró la tarjeta ${resultado.datos.identificador}.`);
    setRegistrada(resultado.datos);
    formulario.reset({ ...formulario.getValues(), identificador: '' });
    formulario.setFocus('identificador');
  });

  return (
    <form onSubmit={(evento) => void enviar(evento)} noValidate className="max-w-2xl space-y-5">
      {registrada && (
        <p
          role="status"
          className="rounded-md border border-emerald-600/40 bg-emerald-600/10 px-3 py-2 text-sm text-emerald-900 dark:text-emerald-100"
        >
          Se registró la tarjeta {registrada.identificador}.{' '}
          <Link href={`/tarjetas/${registrada.id}`} className="font-medium underline">
            Ver la ficha
          </Link>
          . Para registrar otra, escriba su identificador y revise los demás datos.
        </p>
      )}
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
          textoVacio={proveedores.length > 0 ? 'Seleccione' : 'No hay proveedores: cree uno'}
        />
        <DialogoDeProveedor
          alCrear={(opcion) => {
            setProveedores((actuales) => [...actuales, opcion]);
            formulario.setValue('proveedorId', opcion.valor, {
              shouldDirty: true,
              shouldValidate: true,
            });
          }}
        />
      </div>
      <div className="space-y-2">
        <CampoSeleccion
          control={formulario.control}
          nombre="origenId"
          etiqueta="Origen de la adquisición"
          descripcion="Orden de compra, convenio o proyecto."
          opciones={origenes}
          textoVacio={origenes.length > 0 ? 'Seleccione' : 'No hay orígenes: cree uno'}
        />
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
