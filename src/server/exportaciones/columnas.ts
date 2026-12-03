import {
  ACCIONES_DE_LA_BITACORA,
  EVENTOS_DE_ACCESO,
  METODOS_DE_ACCESO,
  MODULOS_DE_LA_BITACORA,
  nombreDe,
  nombreDelRegistro,
  RESULTADOS_DEL_EVENTO,
  textoDelValor,
} from '@/lib/auditoria';
import {
  aFilaDeAcceso,
  aFilaDeEvento,
  type COLUMNAS_DE_LA_FILA,
  type COLUMNAS_DEL_ACCESO,
} from '@/server/consultas/auditoria';
import type { Prisma } from '@/generated/prisma/client';

import type { ColumnaDeExcel } from './excel';

/** Columnas de los archivos exportados de la auditoría: las mismas palabras que la pantalla. */

type EventoExportado = Prisma.EventoAuditoriaGetPayload<{
  select: typeof COLUMNAS_DE_LA_FILA & {
    agenteUsuario: true;
    datosAntes: true;
    datosDespues: true;
  };
}>;

/** Texto de los valores de un evento, o vacío si no los lleva. */
function valores(datos: Prisma.JsonValue): string | null {
  return datos === null ? null : textoDelValor(datos);
}

export const COLUMNAS_DE_LA_BITACORA: readonly ColumnaDeExcel<EventoExportado>[] = [
  { titulo: 'N.° de evento', ancho: 12, valor: (evento) => evento.id.toString() },
  { titulo: 'Fecha y hora', ancho: 20, valor: (evento) => evento.fecha },
  { titulo: 'Usuario', ancho: 28, valor: (evento) => evento.usuarioNombre ?? 'Sistema' },
  { titulo: 'Rol', ancho: 28, valor: (evento) => evento.rolNombre },
  {
    titulo: 'Módulo',
    ancho: 24,
    valor: (evento) => nombreDe(MODULOS_DE_LA_BITACORA, evento.modulo),
  },
  {
    titulo: 'Acción',
    ancho: 24,
    valor: (evento) => nombreDe(ACCIONES_DE_LA_BITACORA, evento.accion),
  },
  {
    titulo: 'Registro',
    ancho: 36,
    valor: (evento) => {
      const { registro } = aFilaDeEvento(evento);
      if (!registro.tipo) return null;
      return `${nombreDelRegistro(registro.tipo)} ${registro.folio ?? registro.id ?? ''}`.trim();
    },
  },
  { titulo: 'Descripción', ancho: 60, valor: (evento) => evento.descripcion },
  {
    titulo: 'Resultado',
    ancho: 12,
    valor: (evento) => nombreDe(RESULTADOS_DEL_EVENTO, evento.resultado),
  },
  { titulo: 'Valores anteriores', ancho: 48, valor: (evento) => valores(evento.datosAntes) },
  { titulo: 'Valores nuevos', ancho: 48, valor: (evento) => valores(evento.datosDespues) },
  { titulo: 'IP', ancho: 16, valor: (evento) => evento.ip },
  { titulo: 'Navegador', ancho: 40, valor: (evento) => evento.agenteUsuario },
];

type AccesoExportado = Prisma.RegistroAccesoGetPayload<{ select: typeof COLUMNAS_DEL_ACCESO }>;

export const COLUMNAS_DE_ACCESOS: readonly ColumnaDeExcel<AccesoExportado>[] = [
  { titulo: 'Fecha y hora', ancho: 20, valor: (acceso) => acceso.fecha },
  { titulo: 'Usuario', ancho: 28, valor: (acceso) => acceso.usuario?.name ?? null },
  {
    titulo: 'Correo',
    ancho: 32,
    valor: (acceso) => acceso.usuario?.email ?? acceso.correoIntentado,
  },
  { titulo: 'Evento', ancho: 28, valor: (acceso) => nombreDe(EVENTOS_DE_ACCESO, acceso.evento) },
  {
    titulo: 'Método',
    ancho: 18,
    valor: (acceso) => (acceso.metodo ? nombreDe(METODOS_DE_ACCESO, acceso.metodo) : null),
  },
  { titulo: 'Detalle', ancho: 40, valor: (acceso) => aFilaDeAcceso(acceso).detalle || null },
  { titulo: 'IP', ancho: 16, valor: (acceso) => acceso.ip },
  { titulo: 'Navegador', ancho: 28, valor: (acceso) => aFilaDeAcceso(acceso).navegador },
];
