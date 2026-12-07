import Link from 'next/link';

import { EnlaceDeRegreso } from '@/components/comunes/enlace-de-regreso';
import {
  NavegacionDeSecciones,
  seccionesDeFicha,
} from '@/components/comunes/navegacion-de-secciones';
import { TablaPaginada, type ColumnaDeTabla } from '@/components/comunes/tabla-paginada';
import { ACCIONES_DE_LA_BITACORA, nombreDe } from '@/lib/auditoria';
import { formatearFechaHora } from '@/lib/formato';
import type { ParametrosDeBusqueda } from '@/lib/listados';
import type { FilaDeEvento, ParametrosDelHistorial } from '@/server/consultas/auditoria';

import { ResultadoDelEvento, UsuarioDelEvento } from './celdas';

type Propiedades = {
  regreso: { href: string; texto: string };
  /** Nombre del registro. */
  titulo: string;
  /** Ruta de la ficha: el historial es su ruta hija `historial`. */
  ruta: string;
  /** Nombre de la pestaña de la ficha, si no es «Ficha». */
  tituloDeLaFicha?: string;
  descripcion: string;
  historial: { filas: readonly FilaDeEvento[]; total: number };
  parametros: ParametrosDelHistorial;
  busqueda: ParametrosDeBusqueda;
  /** Si el usuario puede abrir cada evento en la bitácora (`auditoria.ver_bitacora`). */
  enlazarAlDetalle: boolean;
};

type PropiedadesDeLaTabla = {
  /** Nombre del registro. */
  titulo: string;
  /** Ruta de la pestaña «Historial», para armar los enlaces del listado. */
  ruta: string;
  historial: { filas: readonly FilaDeEvento[]; total: number };
  parametros: ParametrosDelHistorial;
  busqueda: ParametrosDeBusqueda;
  /** Si el usuario puede abrir cada evento en la bitácora (`auditoria.ver_bitacora`). */
  enlazarAlDetalle: boolean;
};

/**
 * Eventos de la bitácora de un registro (B.4), del más reciente al más antiguo, con fecha, usuario,
 * acción, descripción y resultado. La usan las fichas que arman su propio encabezado, como la de la
 * tarjeta.
 */
export function TablaDeHistorial({
  titulo,
  ruta,
  historial,
  parametros,
  busqueda,
  enlazarAlDetalle,
}: PropiedadesDeLaTabla) {
  const columnas: ColumnaDeTabla<FilaDeEvento, 'fecha'>[] = [
    {
      clave: 'fecha',
      titulo: 'Fecha y hora',
      orden: 'fecha',
      celda: (fila) =>
        enlazarAlDetalle ? (
          <Link
            href={`/auditoria/bitacora/${fila.id}`}
            className="hover:underline"
            aria-label={`Ver el evento N.° ${fila.id} en la bitácora`}
          >
            {formatearFechaHora(fila.fecha)}
          </Link>
        ) : (
          formatearFechaHora(fila.fecha)
        ),
    },
    {
      clave: 'usuario',
      titulo: 'Usuario',
      celda: (fila) => <UsuarioDelEvento usuario={fila.usuario} />,
    },
    {
      clave: 'accion',
      titulo: 'Acción',
      celda: (fila) => nombreDe(ACCIONES_DE_LA_BITACORA, fila.accion),
    },
    {
      clave: 'descripcion',
      titulo: 'Descripción',
      // Las celdas no parten el texto: una descripción larga se montaría sobre la columna siguiente.
      celda: (fila) => (
        <span className="block max-w-xl min-w-64 whitespace-normal">{fila.descripcion}</span>
      ),
    },
    {
      clave: 'resultado',
      titulo: 'Resultado',
      celda: (fila) => <ResultadoDelEvento resultado={fila.resultado} />,
    },
  ];

  return (
    <TablaPaginada
      titulo={`Historial de ${titulo}`}
      ruta={ruta}
      columnas={columnas}
      filas={historial.filas}
      claveDeFila={(fila) => fila.id}
      total={historial.total}
      parametros={parametros}
      busqueda={busqueda}
      vacio={{
        titulo: 'Sin eventos',
        descripcion: 'No hay eventos de este registro en la bitácora de auditoría.',
      }}
    />
  );
}

/**
 * Pestaña «Historial» de una ficha (B.4; docs/06-modulos-y-pantallas.md, regla 8): los eventos de
 * la bitácora de ese registro, del más reciente al más antiguo, con fecha, usuario, acción,
 * descripción y resultado.
 */
export function HistorialDeFicha({
  regreso,
  titulo,
  ruta,
  tituloDeLaFicha,
  descripcion,
  historial,
  parametros,
  busqueda,
  enlazarAlDetalle,
}: Propiedades) {
  const rutaDelHistorial = `${ruta}/historial`;
  return (
    <div className="space-y-6">
      <EnlaceDeRegreso href={regreso.href}>{regreso.texto}</EnlaceDeRegreso>
      <h1 className="text-2xl font-semibold break-words">{titulo}</h1>
      <NavegacionDeSecciones
        etiqueta="Secciones de la ficha"
        secciones={seccionesDeFicha(ruta, tituloDeLaFicha)}
        actual={rutaDelHistorial}
      />
      <p className="max-w-2xl text-muted-foreground">{descripcion}</p>
      <TablaDeHistorial
        titulo={titulo}
        ruta={rutaDelHistorial}
        historial={historial}
        parametros={parametros}
        busqueda={busqueda}
        enlazarAlDetalle={enlazarAlDetalle}
      />
    </div>
  );
}
