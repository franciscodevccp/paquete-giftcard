'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import { useRouter } from 'next/navigation';
import { useForm, useWatch } from 'react-hook-form';
import { toast } from 'sonner';
import type { z } from 'zod';

import { aplicarErroresDeCampos } from '@/components/comunes/errores-de-campos';
import { BotonEnviar, CampoSeleccion, CampoTexto } from '@/components/comunes/formulario';
import { REGIONES } from '@/lib/regiones';
import {
  esquemaDeUnidadNueva,
  NOMBRES_DE_TIPO,
  SUPERIORES_PERMITIDOS,
  TIPOS_DE_UNIDAD_CREABLES,
  type TipoDeUnidad,
} from '@/lib/unidades';
import { crearUnidadOrganizacional } from '@/server/acciones/unidades';

type Superior = { id: string; tipo: TipoDeUnidad; codigo: string; nombre: string; nivel: number };

type Datos = z.input<typeof esquemaDeUnidadNueva>;

/** Nueva unidad (J.9): tipo, código, nombre, unidad superior y, si es regional, la región. */
export function FormularioDeUnidad({ superiores }: { superiores: readonly Superior[] }) {
  const router = useRouter();
  const formulario = useForm<Datos, unknown, z.output<typeof esquemaDeUnidadNueva>>({
    resolver: zodResolver(esquemaDeUnidadNueva),
    defaultValues: { tipo: 'RESIDENCIA_FAMILIAR', codigo: '', nombre: '', padreId: '' },
  });
  const tipo = useWatch({ control: formulario.control, name: 'tipo' });
  const permitidos = SUPERIORES_PERMITIDOS[tipo];

  const enviar = formulario.handleSubmit(async (datos) => {
    const resultado = await crearUnidadOrganizacional(datos);
    if (resultado.ok) {
      toast.success('Se creó la unidad.');
      router.push('/administracion/unidades');
      return;
    }
    aplicarErroresDeCampos(formulario, resultado.error, [
      'codigo',
      'nombre',
      'padreId',
      'regionCodigo',
    ]);
  });

  return (
    <form onSubmit={(evento) => void enviar(evento)} noValidate className="max-w-xl space-y-4">
      <CampoSeleccion
        control={formulario.control}
        nombre="tipo"
        etiqueta="Tipo de unidad"
        opciones={TIPOS_DE_UNIDAD_CREABLES.map((valor) => ({
          valor,
          etiqueta: NOMBRES_DE_TIPO[valor],
        }))}
      />
      <CampoTexto
        control={formulario.control}
        nombre="codigo"
        etiqueta="Código"
        descripcion="Hasta 20 letras, números o guiones. Por ejemplo, RF-041."
      />
      <CampoTexto control={formulario.control} nombre="nombre" etiqueta="Nombre" />
      <CampoSeleccion
        control={formulario.control}
        nombre="padreId"
        etiqueta="Unidad superior"
        descripcion={`Debe ser una ${permitidos.map((permitido) => NOMBRES_DE_TIPO[permitido]).join(' o ')} activa.`}
        opciones={superiores
          .filter((superior) => permitidos.includes(superior.tipo))
          .map((superior) => ({
            valor: superior.id,
            etiqueta: `${superior.codigo} · ${superior.nombre}`,
          }))}
      />
      {tipo === 'DIRECCION_REGIONAL' && (
        <CampoSeleccion
          control={formulario.control}
          nombre="regionCodigo"
          etiqueta="Región"
          opciones={REGIONES.map((region) => ({ valor: region.codigo, etiqueta: region.nombre }))}
        />
      )}
      <BotonEnviar enviando={formulario.formState.isSubmitting}>Crear unidad</BotonEnviar>
    </form>
  );
}
