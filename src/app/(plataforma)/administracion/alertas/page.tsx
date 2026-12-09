import type { Metadata } from 'next';
import Link from 'next/link';

import { EnlaceDeRegreso } from '@/components/comunes/enlace-de-regreso';
import { EtiquetaEstado } from '@/components/comunes/etiqueta-estado';
import { TablaCompleta, type ColumnaDeTablaCompleta } from '@/components/comunes/tabla-completa';
import { FormularioDeParametro } from '@/components/configuracion/formulario-de-parametro';
import { listarReglasDeAlerta, type FilaDeReglaDeAlerta } from '@/server/consultas/alertas';
import { obtenerParametro } from '@/server/consultas/parametros';
import { exigirPermisoNacionalEnPagina } from '@/server/sesion';

export const metadata: Metadata = { title: 'Reglas de alerta' };

const RUTA = '/administracion/alertas';

const COLUMNAS: ColumnaDeTablaCompleta<FilaDeReglaDeAlerta>[] = [
  {
    clave: 'tipo',
    titulo: 'Alerta',
    ancho: 'md:w-64',
    celda: (regla) => (
      <span className="block max-w-64 min-w-40 whitespace-normal">
        <Link href={`${RUTA}/${regla.id}`} className="font-medium hover:underline">
          {regla.nombre}
        </Link>
        <span className="block text-xs text-muted-foreground">{regla.descripcion}</span>
      </span>
    ),
  },
  {
    clave: 'estado',
    titulo: 'Estado',
    celda: (regla) =>
      regla.activa ? (
        <EtiquetaEstado etiqueta="Activa" tono="exito" />
      ) : (
        <EtiquetaEstado etiqueta="Desactivada" tono="neutro" />
      ),
  },
  {
    clave: 'severidad',
    titulo: 'Severidad',
    celda: (regla) => (
      <EtiquetaEstado etiqueta={regla.severidad.etiqueta} tono={regla.severidad.tono} />
    ),
  },
  { clave: 'umbral', titulo: 'Umbral', celda: (regla) => regla.umbral ?? 'Sin umbral' },
  { clave: 'canales', titulo: 'Canales', celda: (regla) => regla.canales },
  {
    clave: 'destinatarios',
    titulo: 'Destinatarios',
    celda: (regla) => (
      <span className="block max-w-72 min-w-40 whitespace-normal">
        {regla.destinatarios.length > 0 ? regla.destinatarios.join(', ') : 'Nadie'}
      </span>
    ),
  },
];

/**
 * Reglas de alerta (L.4, J.12; docs/06-modulos-y-pantallas.md, módulo 8): cada tipo que evalúa la
 * plataforma, con su estado, su umbral en días, sus canales y sus destinatarios, y cada cuántos días
 * se recuerdan las alertas activas. Valen para toda la institución: exigen `alertas.configurar`
 * nacional.
 */
export default async function ReglasDeAlerta() {
  const usuario = await exigirPermisoNacionalEnPagina('alertas.configurar');
  const { reglas, recordatorio } = await listarReglasDeAlerta(usuario);
  // El recordatorio es un parámetro: lo cambia aquí quien administra los parámetros.
  const parametro = recordatorio.parametroId
    ? await obtenerParametro(usuario, recordatorio.parametroId)
    : null;

  return (
    <div className="space-y-6">
      <EnlaceDeRegreso href="/administracion">Administración</EnlaceDeRegreso>
      <div className="space-y-1">
        <h1 className="text-2xl font-semibold">Reglas de alerta</h1>
        <p className="max-w-2xl text-muted-foreground">
          La plataforma revisa cada hora las condiciones de cada alerta activa. Abra una regla para
          activarla o desactivarla, elegir sus canales y sus destinatarios, y cambiar su umbral en
          días.
        </p>
      </div>

      <TablaCompleta
        titulo="Reglas de alerta"
        columnas={COLUMNAS}
        filas={reglas}
        claveDeFila={(regla) => regla.id}
      />

      <section aria-labelledby="recordatorios" className="space-y-2">
        <h2 id="recordatorios" className="text-lg font-semibold">
          Recordatorios
        </h2>
        <p className="max-w-2xl text-sm text-muted-foreground">
          Mientras una alerta sigue activa, la plataforma la recuerda a sus destinatarios cada{' '}
          <span className="font-medium text-foreground">{recordatorio.valor}</span>.{' '}
          {parametro?.editable ? (
            <>
              Es un parámetro de la plataforma: el valor nuevo rige desde la próxima revisión, y el
              cambio queda en el{' '}
              <Link
                href={`/administracion/parametros/${parametro.id}/historial`}
                className="font-medium text-foreground underline-offset-4 hover:underline"
              >
                historial del parámetro
              </Link>
              .
            </>
          ) : (
            'Lo cambia quien administra los parámetros de la plataforma.'
          )}
        </p>
        {parametro?.editable && (
          <FormularioDeParametro
            key={parametro.version}
            parametro={{
              id: parametro.id,
              version: parametro.version,
              tipo: parametro.tipo,
              rango: parametro.rango,
              opciones: parametro.opciones,
              valor: parametro.valorEnElFormulario,
            }}
          />
        )}
      </section>
    </div>
  );
}
