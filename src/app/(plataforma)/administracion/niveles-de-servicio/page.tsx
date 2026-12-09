import type { Metadata } from 'next';
import Link from 'next/link';

import { EnlaceDeRegreso } from '@/components/comunes/enlace-de-regreso';
import { EstadoVacio } from '@/components/comunes/estado-vacio';
import { EtiquetaEstado } from '@/components/comunes/etiqueta-estado';
import { TablaCompleta, type ColumnaDeTablaCompleta } from '@/components/comunes/tabla-completa';
import { formatearFechaHora } from '@/lib/formato';
import {
  listarNivelesDeServicio,
  type FilaDeNivelDeServicio,
} from '@/server/consultas/niveles-de-servicio';
import { datosDeLaMesaDeAyuda } from '@/server/consultas/tickets';
import { exigirPermisoNacionalEnPagina } from '@/server/sesion';

export const metadata: Metadata = { title: 'Niveles de servicio' };

const RUTA = '/administracion/niveles-de-servicio';

const COLUMNAS: ColumnaDeTablaCompleta<FilaDeNivelDeServicio>[] = [
  {
    clave: 'nivel',
    titulo: 'Nivel',
    ancho: 'md:w-36',
    celda: (fila) => (
      <Link href={`${RUTA}/${fila.nivel}`} className="hover:underline">
        <EtiquetaEstado etiqueta={fila.nombre} tono={fila.tono} />
      </Link>
    ),
  },
  {
    clave: 'definicion',
    titulo: 'Cuándo se usa',
    celda: (fila) => (
      <span className="block min-w-56 whitespace-normal text-muted-foreground">
        {fila.definicion}
      </span>
    ),
  },
  {
    clave: 'respuesta',
    titulo: 'Respuesta máxima',
    ancho: 'md:w-44',
    celda: (fila) => fila.respuesta,
  },
  {
    clave: 'solucion',
    titulo: 'Solución máxima',
    ancho: 'md:w-44',
    celda: (fila) => fila.solucion,
  },
  {
    clave: 'cambio',
    titulo: 'Último cambio',
    ancho: 'md:w-44',
    celda: (fila) =>
      fila.actualizadoEn ? (
        <span className="block min-w-40 whitespace-normal">
          {formatearFechaHora(fila.actualizadoEn)}
          <span className="block text-muted-foreground">{fila.actualizadoPor ?? '—'}</span>
        </span>
      ) : (
        <span className="text-muted-foreground">Valor de las bases</span>
      ),
  },
];

/**
 * Tabla de niveles de servicio (K.8, K.10 a K.13; RN-116 a RN-118): el plazo máximo de respuesta y
 * de solución de cada nivel de ticket, con los valores de las bases mientras nadie los cambie. Un
 * cambio rige para los tickets que se registren o se reclasifiquen después.
 */
export default async function NivelesDeServicio() {
  const usuario = await exigirPermisoNacionalEnPagina('admin.parametros');
  const [niveles, horario] = await Promise.all([
    listarNivelesDeServicio(usuario),
    datosDeLaMesaDeAyuda(),
  ]);

  return (
    <div className="space-y-6">
      <EnlaceDeRegreso href="/administracion">Administración</EnlaceDeRegreso>
      <div className="space-y-1">
        <h1 className="text-2xl font-semibold">Niveles de servicio</h1>
        <p className="max-w-3xl text-muted-foreground">
          Plazo máximo de respuesta y de solución de los tickets de soporte, según su nivel. Al
          registrar un ticket se calculan sus vencimientos con esta tabla; un cambio rige para los
          tickets que se registren o se reclasifiquen después.
        </p>
      </div>

      {niveles.length === 0 ? (
        <EstadoVacio
          titulo="No hay niveles de servicio"
          descripcion="Los niveles se cargan al iniciar la plataforma. Si no aparecen, avise al equipo de soporte."
        />
      ) : (
        <TablaCompleta
          titulo="Niveles de servicio"
          columnas={COLUMNAS}
          filas={niveles}
          claveDeFila={(fila) => fila.nivel}
        />
      )}

      <section aria-labelledby="horario-habil" className="max-w-3xl space-y-2">
        <h2 id="horario-habil" className="text-lg font-semibold">
          Horario hábil
        </h2>
        <p className="text-sm text-muted-foreground">
          Los plazos cuentan de lunes a viernes, de {horario.inicio} a {horario.fin}, sin los{' '}
          <Link href="/administracion/feriados" className="underline underline-offset-4">
            feriados
          </Link>
          . Un plazo en horas hábiles cuenta solo el tiempo dentro del horario; uno en días hábiles
          vence a la misma hora, tantos días hábiles después. Si el ticket se registra fuera del
          horario, el plazo empieza al abrir el día hábil siguiente. El horario se cambia en{' '}
          <Link href="/administracion/parametros" className="underline underline-offset-4">
            Parámetros y reglas de negocio
          </Link>
          .
        </p>
      </section>
    </div>
  );
}
