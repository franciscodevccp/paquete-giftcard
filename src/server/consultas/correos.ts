import type { EstadoCorreo, PlantillaCorreo, Prisma } from '@/generated/prisma/client';
import { ESTADOS_DE_CORREO, PLANTILLAS_DE_CORREO } from '@/lib/alertas';
import { inicioDelDiaDe } from '@/lib/fechas';
import type { ConfiguracionDeListado, ParametrosDeListado } from '@/lib/listados';
import { limitesDeCorreo, type LimitesDeCorreo } from '@/server/correo/limites';
import { db } from '@/server/db';
import type { ClaveDePermiso } from '@/server/permisos/catalogo';
import type { ContextoDeUsuario } from '@/server/permisos/contexto';
import { exigirPermisoNacional } from '@/server/permisos/verificar';

/**
 * Bandeja de salida de los correos (O.14, T7.3; docs/06-modulos-y-pantallas.md, módulo 13). Vale
 * para toda la institución: se ve con `admin.correos` de alcance nacional, y sin ese alcance responde
 * «sin permiso». Muestra el destinatario, el asunto, el estado y la fecha de cada correo, nunca su
 * contenido.
 */

const PERMISO_DE_LA_BANDEJA: ClaveDePermiso = 'admin.correos';

export const LISTADO_DE_CORREOS = {
  ordenes: ['creado', 'destinatario'],
  ordenPorDefecto: 'creado',
  direccionPorDefecto: 'desc',
  filtros: {
    estado: Object.keys(ESTADOS_DE_CORREO),
    plantilla: Object.keys(PLANTILLAS_DE_CORREO),
  },
} as const satisfies ConfiguracionDeListado<string, string>;

export type ParametrosDeCorreos = ParametrosDeListado<
  (typeof LISTADO_DE_CORREOS.ordenes)[number],
  keyof typeof LISTADO_DE_CORREOS.filtros
>;

export type FilaDeCorreo = {
  id: string;
  creadoEn: Date;
  destinatario: string;
  asunto: string;
  plantilla: PlantillaCorreo;
  estado: EstadoCorreo;
  intentos: number;
  error: string | null;
  enviadoEn: Date | null;
};

/** Los correos de la bandeja de salida, con búsqueda, filtros, orden y paginación. */
export async function listarCorreos(
  usuario: ContextoDeUsuario,
  parametros: ParametrosDeCorreos,
): Promise<{ filas: FilaDeCorreo[]; total: number }> {
  exigirPermisoNacional(usuario, PERMISO_DE_LA_BANDEJA);
  const { busqueda, filtros, direccion } = parametros;
  const where: Prisma.CorreoEnviadoWhereInput = {
    AND: [
      busqueda
        ? {
            OR: [
              { destinatario: { contains: busqueda, mode: 'insensitive' } },
              { asunto: { contains: busqueda, mode: 'insensitive' } },
            ],
          }
        : {},
      // Los filtros ya se validaron contra la lista cerrada de LISTADO_DE_CORREOS.
      filtros.estado ? { estado: filtros.estado as EstadoCorreo } : {},
      filtros.plantilla ? { plantilla: filtros.plantilla as PlantillaCorreo } : {},
    ],
  };
  const orden: Prisma.CorreoEnviadoOrderByWithRelationInput[] =
    parametros.orden === 'destinatario'
      ? [{ destinatario: direccion }, { creadoEn: 'desc' }, { id: 'desc' }]
      : [{ creadoEn: direccion }, { id: direccion }];
  const [total, filas] = await Promise.all([
    db.correoEnviado.count({ where }),
    db.correoEnviado.findMany({
      where,
      orderBy: orden,
      skip: (parametros.pagina - 1) * parametros.tamano,
      take: parametros.tamano,
      select: {
        id: true,
        creadoEn: true,
        destinatario: true,
        asunto: true,
        plantilla: true,
        estado: true,
        intentos: true,
        error: true,
        enviadoEn: true,
      },
    }),
  ]);
  return { filas, total };
}

/** Los límites de la DEMO y cuántos correos van hoy, o null fuera de la DEMO. */
export async function limitesDeLaBandeja(
  usuario: ContextoDeUsuario,
): Promise<(LimitesDeCorreo & { enviadosHoy: number }) | null> {
  exigirPermisoNacional(usuario, PERMISO_DE_LA_BANDEJA);
  const limites = limitesDeCorreo();
  if (!limites) return null;
  const enviadosHoy = await db.correoEnviado.count({
    where: { creadoEn: { gte: inicioDelDiaDe(new Date()) }, estado: { not: 'BLOQUEADO_DEMO' } },
  });
  return { ...limites, enviadosHoy };
}
