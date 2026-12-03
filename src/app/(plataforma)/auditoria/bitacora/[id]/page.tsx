import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';

import { ResultadoDelEvento } from '@/components/auditoria/celdas';
import { EnlaceDeRegreso } from '@/components/comunes/enlace-de-regreso';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import {
  ACCIONES_DE_LA_BITACORA,
  cambiosDelEvento,
  fichaDelRegistro,
  MODULOS_DE_LA_BITACORA,
  nombreDe,
  nombreDelRegistro,
} from '@/lib/auditoria';
import { formatearFechaHora } from '@/lib/formato';
import { describirNavegador } from '@/lib/usuarios';
import { obtenerEvento } from '@/server/consultas/auditoria';
import { exigirPermisoEnPagina } from '@/server/sesion';

export const metadata: Metadata = { title: 'Detalle del evento' };

// En pantallas angostas, la tabla se desplaza de lado con la primera columna fija.
const PRIMERA_COLUMNA_TITULO = 'sticky left-0 z-10 bg-background';
const PRIMERA_COLUMNA = 'sticky left-0 bg-background font-medium';

/**
 * Detalle de un evento de la bitácora (B.4, J.13): quién, cuándo, desde dónde y sobre qué registro,
 * cada campo que cambió con su valor anterior y su valor nuevo, y las huellas que lo encadenan. Solo
 * se lee: no hay botones para editarlo ni borrarlo.
 */
export default async function DetalleDelEvento({ params }: { params: Promise<{ id: string }> }) {
  const usuario = await exigirPermisoEnPagina('auditoria.ver_bitacora');
  const { id } = await params;
  const evento = await obtenerEvento(usuario, id);
  if (!evento) notFound();

  const cambios = cambiosDelEvento(evento.datosAntes, evento.datosDespues);
  const { registro } = evento;
  const ficha = registro.tipo && registro.id ? fichaDelRegistro(registro.tipo, registro.id) : null;
  const referencia = registro.folio ?? registro.id;

  return (
    <div className="space-y-8">
      <EnlaceDeRegreso href="/auditoria/bitacora">Bitácora de auditoría</EnlaceDeRegreso>
      <div className="space-y-2">
        <h1 className="text-2xl font-semibold">Evento N.° {evento.id}</h1>
        <div className="flex flex-wrap items-center gap-2">
          <ResultadoDelEvento resultado={evento.resultado} />
          <span className="text-sm text-muted-foreground">{formatearFechaHora(evento.fecha)}</span>
        </div>
        <p className="max-w-3xl break-words">{evento.descripcion}</p>
      </div>

      <section aria-labelledby="datos-del-evento" className="space-y-3">
        <h2 id="datos-del-evento" className="text-lg font-semibold">
          Datos del evento
        </h2>
        <dl className="grid max-w-3xl gap-x-6 gap-y-2 text-sm sm:grid-cols-[auto_1fr]">
          <dt className="text-muted-foreground">Fecha y hora</dt>
          <dd>{formatearFechaHora(evento.fecha)}</dd>
          <dt className="text-muted-foreground">Usuario</dt>
          <dd>{evento.usuario.nombre ?? 'Sistema'}</dd>
          <dt className="text-muted-foreground">Rol</dt>
          <dd>{evento.usuario.rol ?? '—'}</dd>
          <dt className="text-muted-foreground">Módulo</dt>
          <dd>{nombreDe(MODULOS_DE_LA_BITACORA, evento.modulo)}</dd>
          <dt className="text-muted-foreground">Acción</dt>
          <dd>{nombreDe(ACCIONES_DE_LA_BITACORA, evento.accion)}</dd>
          <dt className="text-muted-foreground">Registro</dt>
          <dd className="break-all">
            {registro.tipo ? (
              <>
                {nombreDelRegistro(registro.tipo)}
                {referencia && ' '}
                {referencia &&
                  (ficha ? (
                    <Link href={ficha} className="underline underline-offset-2">
                      {referencia}
                    </Link>
                  ) : (
                    referencia
                  ))}
              </>
            ) : (
              '—'
            )}
          </dd>
          <dt className="text-muted-foreground">IP</dt>
          <dd>{evento.ip ?? '—'}</dd>
          <dt className="text-muted-foreground">Navegador</dt>
          <dd>
            {describirNavegador(evento.agenteUsuario)}
            {evento.agenteUsuario && (
              <span className="block text-xs break-all text-muted-foreground">
                {evento.agenteUsuario}
              </span>
            )}
          </dd>
        </dl>
      </section>

      <section aria-labelledby="valores-del-evento" className="space-y-3">
        <h2 id="valores-del-evento" className="text-lg font-semibold">
          Valores anteriores y nuevos
        </h2>
        {cambios.length === 0 ? (
          <p className="text-sm">Este evento no registra valores.</p>
        ) : (
          <div className="max-w-4xl rounded-lg border">
            <Table aria-label="Valores anteriores y nuevos">
              <TableHeader>
                <TableRow>
                  <TableHead className={PRIMERA_COLUMNA_TITULO}>Campo</TableHead>
                  <TableHead>Valor anterior</TableHead>
                  <TableHead>Valor nuevo</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {cambios.map((cambio) => (
                  <TableRow key={cambio.campo}>
                    <TableCell className={PRIMERA_COLUMNA}>{cambio.campo}</TableCell>
                    <TableCell className="min-w-48 align-top whitespace-normal break-words">
                      {cambio.antes}
                    </TableCell>
                    <TableCell className="min-w-48 align-top whitespace-normal break-words">
                      {cambio.despues}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        )}
      </section>

      <section aria-labelledby="huellas-del-evento" className="space-y-3">
        <div className="space-y-1">
          <h2 id="huellas-del-evento" className="text-lg font-semibold">
            Huellas
          </h2>
          <p className="max-w-2xl text-sm text-muted-foreground">
            La huella resume el evento junto con la huella del anterior. Si alguien cambia o borra
            un evento, la cadena deja de cuadrar y la verificación diaria lo informa.
          </p>
        </div>
        <dl className="grid max-w-3xl gap-x-6 gap-y-2 text-sm sm:grid-cols-[auto_1fr]">
          <dt className="text-muted-foreground">Huella anterior</dt>
          <dd className="font-mono text-xs break-all">
            {evento.hashAnterior ?? 'Ninguna: es el primer evento'}
          </dd>
          <dt className="text-muted-foreground">Huella</dt>
          <dd className="font-mono text-xs break-all">{evento.hash}</dd>
        </dl>
      </section>
    </div>
  );
}
