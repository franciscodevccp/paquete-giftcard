import { afterAll, beforeEach, describe, expect, test } from 'vitest';

import { leerParametrosDeListado, type ParametrosDeBusqueda } from '@/lib/listados';
import {
  crearClienteDeAcciones,
  transaccionDeLaAplicacion,
  type ContextoDeUsuario,
} from '@/server/acciones/cliente';
import { accionesDeConfiguracion } from '@/server/acciones/definiciones/configuracion';
import { accionesDeUnidades } from '@/server/acciones/definiciones/unidades';
import { bitacoraDeLaAplicacion } from '@/server/auditoria/bitacora';
import { CATALOGOS } from '@/server/configuracion/catalogos';
import { ESTADOS_INICIALES, TRANSICIONES_DE_TARJETA } from '@/server/configuracion/estados';
import { CLAVES_DE_PARAMETRO } from '@/server/configuracion/parametros';
import { sincronizarConfiguracion } from '@/server/configuracion/sincronizar';
import {
  historialDeEstado,
  historialDeParametro,
  historialDeTransiciones,
  historialDeValorDeCatalogo,
  LISTADO_DEL_HISTORIAL,
} from '@/server/consultas/auditoria';
import {
  LISTADO_DE_VALORES,
  listarCatalogos,
  listarValoresDeCatalogo,
  obtenerCatalogo,
  obtenerValorDeCatalogo,
  opcionesDeCatalogo,
  siguienteOrden,
} from '@/server/consultas/catalogos';
import {
  etiquetasDeEstados,
  listarEstados,
  listarTransiciones,
  obtenerEstado,
  subestadosDeTarjeta,
} from '@/server/consultas/estados';
import { listarParametros, obtenerParametro } from '@/server/consultas/parametros';
import { db } from '@/server/db';
import type { ResultadoDeAccion } from '@/server/errores';
import type { ClaveDePermiso } from '@/server/permisos/catalogo';
import {
  leerParametros,
  leerParametrosDeCarga,
  leerParametrosDeSeguridad,
} from '@/server/parametros';
import { crearRegistro } from '@/server/registro';
import { contenidoDe } from '@/server/servicios/archivos-de-carga';
import { leerArchivoDeUnidades } from '@/server/servicios/carga-de-unidades';
import { cerrarSesionesVencidas } from '@/server/servicios/sesiones';
import { crearEstructuraBase } from '@/server/servicios/unidades';
import { crearUsuarioConClave } from '@/server/servicios/usuarios';

import { clienteDueno, desconectarDueno, limpiarBase } from './utilidades/base';
import { crearUsuarioDePrueba } from './utilidades/usuarios';

/**
 * Catálogos, estados, transiciones y parámetros (T1.7: L.1, L.4, J.12). Las acciones corren con la
 * bitácora real de la aplicación, para seguir cada cambio hasta el historial de su ficha. Antes de
 * cada prueba, la base recibe la copia de lo que define el código, como al iniciar el servidor.
 */

const ROL = 'Administrador de plataforma';
const TODO_EL_PAIS = ['/nac/'];
const BIOBIO = ['/nac/r08/'];
const SIN_PERMISO = { tipo: 'SIN_PERMISO', mensaje: 'No tiene permiso para esta acción.' };

type Persona = { id: string; nombre: string };

let administracion: Persona;

beforeEach(async () => {
  await limpiarBase();
  await db.$transaction(async (tx) => {
    await crearEstructuraBase(tx);
    await sincronizarConfiguracion(tx);
  });
  administracion = await crearPersona('Administración de prueba', 'administracion@ejemplo.cl');
});

afterAll(async () => {
  await desconectarDueno();
  await db.$disconnect();
});

async function crearPersona(nombre: string, correo: string): Promise<Persona> {
  const { id } = await crearUsuarioDePrueba({ nombre, correo, clave: 'clave-de-prueba-larga' });
  return { id, nombre };
}

/** Contexto de `persona` con esos permisos en ese alcance: todo el país, si no se indica otro. */
function contexto(
  persona: Persona,
  permisos: readonly ClaveDePermiso[],
  alcance: readonly string[] = TODO_EL_PAIS,
): ContextoDeUsuario {
  return {
    id: persona.id,
    nombre: persona.nombre,
    rol: ROL,
    permisos: new Set(permisos),
    alcances: new Map(permisos.map((permiso) => [permiso, alcance])),
  };
}

/** La administración de la plataforma: catálogos, parámetros y unidades en todo el país. */
function administrador(): ContextoDeUsuario {
  return contexto(administracion, ['admin.catalogos', 'admin.parametros', 'admin.unidades']);
}

/** Las acciones ejecutadas como `usuario`, con la bitácora de la aplicación. */
function accionesComo(usuario: ContextoDeUsuario) {
  const definirAccion = crearClienteDeAcciones({
    obtenerSesion: () => Promise.resolve(usuario),
    obtenerOrigen: () =>
      Promise.resolve({ ip: '203.0.113.7', agenteUsuario: 'Navegador de prueba' }),
    bitacora: bitacoraDeLaAplicacion,
    enTransaccion: transaccionDeLaAplicacion,
    registro: crearRegistro({ nivel: 'silent' }),
    exigirLimite: () => Promise.resolve(),
  });
  return {
    crearValorDeCatalogo: definirAccion(accionesDeConfiguracion.crearValorDeCatalogo),
    editarValorDeCatalogo: definirAccion(accionesDeConfiguracion.editarValorDeCatalogo),
    cambiarEstadoDeValor: definirAccion(accionesDeConfiguracion.cambiarEstadoDeValor),
    editarEstado: definirAccion(accionesDeConfiguracion.editarEstado),
    editarTransiciones: definirAccion(accionesDeConfiguracion.editarTransiciones),
    editarParametro: definirAccion(accionesDeConfiguracion.editarParametro),
    revisarCargaDeUnidades: definirAccion(accionesDeUnidades.revisarCargaDeUnidades),
  };
}

function datos<T>(resultado: ResultadoDeAccion<T>): T {
  if (!resultado.ok) {
    throw new Error(`Acción rechazada: ${resultado.error.tipo} ${JSON.stringify(resultado.error)}`);
  }
  return resultado.datos;
}

function rechazo(resultado: ResultadoDeAccion<unknown>) {
  if (resultado.ok) throw new Error('Se esperaba que la acción se rechazara.');
  return resultado.error;
}

function parametro(clave: string) {
  return db.parametro.findUniqueOrThrow({ where: { clave } });
}

function catalogo(clave: string) {
  return db.catalogo.findUniqueOrThrow({ where: { clave } });
}

async function valor(claveDeCatalogo: string, codigo: string) {
  const { id: catalogoId } = await catalogo(claveDeCatalogo);
  return db.itemCatalogo.findUniqueOrThrow({
    where: { catalogoId_codigo: { catalogoId, codigo } },
  });
}

function estado(entidad: string, codigo: string) {
  return db.estadoConfig.findUniqueOrThrow({ where: { entidad_codigo: { entidad, codigo } } });
}

function transicion(desde: string, hacia: string) {
  return db.transicionConfig.findUniqueOrThrow({
    where: { entidad_desde_hacia: { entidad: 'TARJETA', desde, hacia } },
  });
}

/** Eventos de la bitácora de un registro, del más antiguo al más reciente. */
function eventosDe(entidadTipo: string, entidadId: string) {
  return db.eventoAuditoria.findMany({ where: { entidadTipo, entidadId }, orderBy: { id: 'asc' } });
}

function historial(busqueda: ParametrosDeBusqueda = {}) {
  return leerParametrosDeListado(busqueda, LISTADO_DEL_HISTORIAL);
}

/** Marca de orden de bytes que Excel pone al inicio de un CSV en UTF-8. */
const MARCA_UTF8 = String.fromCharCode(0xfeff);

/** Archivo CSV como lo guarda Excel en UTF-8: con marca de orden de bytes y fin de línea CRLF. */
function archivoCsv(lineas: readonly string[]): File {
  return new File([`${MARCA_UTF8}${lineas.join('\r\n')}\r\n`], 'unidades.csv', {
    type: 'text/csv',
  });
}

describe('L.1 J.12 parámetros y reglas de negocio', () => {
  test('L.1 L.4 J.12 cambiar un parámetro surte efecto sin desplegar y queda en la bitácora', async () => {
    const acciones = accionesComo(administrador());
    const archivo = archivoCsv([
      'Código;Nombre;Tipo;Código superior;Región',
      'RF-100;Residencia Familiar Concepción;Residencia Familiar;R08;',
      'FAE-200;Programa FAE Talcahuano;Programa FAE;R08;',
      'OT-300;Unidad de Apoyo Regional;Otra unidad;R08;Biobío',
    ]);
    // Con el valor inicial, 5.000 filas por archivo, la carga masiva revisa las tres filas.
    expect(datos(await acciones.revisarCargaDeUnidades({ archivo }))).toMatchObject({ validas: 3 });

    const filas = await parametro('carga.max_filas');
    expect(
      datos(await acciones.editarParametro({ id: filas.id, version: filas.version, valor: '2' })),
    ).toEqual({ id: filas.id });

    // La operación siguiente ya usa el valor nuevo: no hubo despliegue ni reinicio.
    expect(rechazo(await acciones.revisarCargaDeUnidades({ archivo })).campos).toEqual({
      archivo: ['El archivo tiene 3 filas: el máximo es 2.'],
    });
    expect(await leerParametrosDeCarga()).toEqual({ maxFilas: 2 });

    // Queda guardado quién lo cambió, y en la bitácora con el valor anterior y el nuevo.
    expect(await parametro('carga.max_filas')).toMatchObject({
      valor: 2,
      version: 1,
      actualizadoPorId: administracion.id,
    });
    const descripcion = 'Cambió el parámetro «Filas por carga masiva» de 5.000 filas a 2 filas';
    expect(await eventosDe('Parametro', filas.id)).toEqual([
      expect.objectContaining({
        usuarioId: administracion.id,
        modulo: 'parametros',
        accion: 'EDITAR',
        resultado: 'OK',
        entidadFolio: 'carga.max_filas',
        descripcion,
        datosAntes: { valor: 5000 },
        datosDespues: { valor: 2 },
      }),
    ]);

    // La ficha muestra el valor vigente y quién lo cambió, y su historial, el evento.
    expect(await obtenerParametro(administrador(), filas.id)).toMatchObject({
      valor: '2 filas',
      inicial: '5.000 filas',
      esInicial: false,
      actualizadoPor: 'Administración de prueba',
      valorEnElFormulario: '2',
    });
    const eventos = await historialDeParametro(administrador(), filas.id, historial());
    expect(eventos?.filas.map((fila) => fila.descripcion)).toEqual([descripcion]);

    // Al volver al valor inicial, la carga vuelve a aceptar el archivo.
    datos(await acciones.editarParametro({ id: filas.id, version: 1, valor: '5.000' }));
    expect(datos(await acciones.revisarCargaDeUnidades({ archivo }))).toMatchObject({ validas: 3 });
  });

  test('L.1 J.12 el valor se revisa según el tipo y el rango del parámetro', async () => {
    const acciones = accionesComo(administrador());
    const editar = async (clave: string, valorEscrito: string) => {
      const actual = await parametro(clave);
      return acciones.editarParametro({
        id: actual.id,
        version: actual.version,
        valor: valorEscrito,
      });
    };
    const errorAl = async (clave: string, valorEscrito: string) =>
      rechazo(await editar(clave, valorEscrito)).campos;

    expect(await errorAl('rendicion.plazo_dias', '0')).toEqual({
      valor: ['Ingrese un valor de 1 a 365 días.'],
    });
    expect(await errorAl('rendicion.plazo_dias', '12,5')).toEqual({
      valor: ['Ingrese un número entero, sin decimales.'],
    });
    expect(await errorAl('rendicion.permite_parcial', 'quizás')).toEqual({
      valor: ['Elija sí o no.'],
    });
    expect(await errorAl('soporte.horario_inicio', '25:00')).toEqual({
      valor: ['Ingrese una hora en formato HH:MM, por ejemplo 09:00.'],
    });
    expect(await errorAl('rendicion.plazo_dias', '')).toEqual({ valor: ['Ingrese el valor.'] });

    datos(await editar('carga.max_filas', '4.500'));
    datos(await editar('rendicion.permite_parcial', 'no'));
    datos(await editar('soporte.horario_inicio', '08:30'));
    expect(
      await leerParametros([
        'carga.max_filas',
        'rendicion.permite_parcial',
        'soporte.horario_inicio',
      ]),
    ).toEqual({
      'carga.max_filas': 4500,
      'rendicion.permite_parcial': false,
      'soporte.horario_inicio': '08:30',
    });
  });

  test('L.1 J.12 las reglas que unen dos parámetros se revisan con el valor vigente del otro', async () => {
    const acciones = accionesComo(administrador());
    const editar = async (clave: string, valorEscrito: string) => {
      const actual = await parametro(clave);
      return acciones.editarParametro({
        id: actual.id,
        version: actual.version,
        valor: valorEscrito,
      });
    };
    const AVISO = 'El aviso antes del plazo debe ser menor que el plazo para rendir.';
    const HORARIO = 'El inicio del horario de soporte debe ser anterior a su fin.';

    // Con el plazo en 30 días, el aviso no llega a 30; con el aviso en 5, el plazo no baja a 5.
    expect(rechazo(await editar('rendicion.aviso_anticipacion_dias', '30')).campos).toEqual({
      valor: [AVISO],
    });
    expect(rechazo(await editar('rendicion.plazo_dias', '5')).campos).toEqual({ valor: [AVISO] });
    datos(await editar('rendicion.plazo_dias', '10'));
    datos(await editar('rendicion.aviso_anticipacion_dias', '9'));

    expect(rechazo(await editar('soporte.horario_inicio', '18:00')).campos).toEqual({
      valor: [HORARIO],
    });
    expect(rechazo(await editar('soporte.horario_fin', '08:59')).campos).toEqual({
      valor: [HORARIO],
    });
    datos(await editar('soporte.horario_fin', '17:30'));
  });

  test('L.1 un parámetro fijo no se cambia, y dos cambios desde la misma versión no se pisan', async () => {
    const acciones = accionesComo(administrador());
    const modo = await parametro('beneficiario.modo');
    expect(
      rechazo(
        await acciones.editarParametro({ id: modo.id, version: modo.version, valor: 'CODIGO' }),
      ),
    ).toMatchObject({
      tipo: 'REGLA_DE_NEGOCIO',
      mensaje: 'Este parámetro se muestra, pero no se cambia desde la plataforma.',
    });
    expect(await obtenerParametro(administrador(), modo.id)).toMatchObject({ editable: false });

    const plazo = await parametro('rendicion.plazo_dias');
    datos(await acciones.editarParametro({ id: plazo.id, version: plazo.version, valor: '20' }));
    expect(
      rechazo(await acciones.editarParametro({ id: plazo.id, version: plazo.version, valor: '40' }))
        .tipo,
    ).toBe('CONFLICTO');
    expect(await parametro('rendicion.plazo_dias')).toMatchObject({ valor: 20, version: 1 });

    // Guardar el mismo valor no cambia la versión ni deja un cambio en el historial.
    datos(await acciones.editarParametro({ id: plazo.id, version: 1, valor: '20' }));
    expect(await parametro('rendicion.plazo_dias')).toMatchObject({ valor: 20, version: 1 });
    expect(await eventosDe('Parametro', plazo.id)).toHaveLength(1);
  });

  test('L.1 sin la fila en la base, o con un valor que no corresponde, rige el valor inicial', async () => {
    await limpiarBase();
    const iniciales = {
      intentosFallidosMax: 5,
      bloqueoMinutos: 15,
      sesionInactividadMinutos: 30,
      claveLargoMinimo: 12,
    };
    expect(await leerParametrosDeSeguridad()).toEqual(iniciales);

    await db.$transaction((tx) => sincronizarConfiguracion(tx));
    const dueno = clienteDueno();
    await dueno.parametro.update({
      where: { clave: 'seguridad.intentos_fallidos_max' },
      data: { valor: 'muchos' },
    });
    await dueno.parametro.update({
      where: { clave: 'seguridad.bloqueo_minutos' },
      data: { valor: 0 },
    });
    expect(await leerParametrosDeSeguridad()).toEqual(iniciales);
  });

  test('L.1 dentro de una transacción, los servicios leen los parámetros con ella', async () => {
    const ahora = new Date('2026-12-04T15:00:00.000Z');
    const minutosAntes = (minutos: number) => new Date(ahora.getTime() - minutos * 60_000);
    class Deshacer extends Error {}

    const trabajo = db.$transaction(async (tx) => {
      // Cambios que la transacción todavía no confirma: solo los ve quien lee con ella.
      await tx.parametro.update({
        where: { clave: 'seguridad.clave_largo_minimo' },
        data: { valor: 20 },
      });
      await tx.parametro.update({
        where: { clave: 'seguridad.sesion_inactividad_minutos' },
        data: { valor: 5 },
      });
      await tx.parametro.update({ where: { clave: 'carga.max_filas' }, data: { valor: 1 } });

      // Una contraseña de 16 caracteres ya no alcanza el largo mínimo.
      const nacional = await tx.unidadOrganizacional.findFirstOrThrow({ where: { codigo: 'NAC' } });
      await expect(
        crearUsuarioConClave(tx, {
          nombre: 'Persona nueva',
          correo: 'persona.nueva@ejemplo.cl',
          clave: 'clave-de-16-letr',
          unidadPrincipalId: nacional.id,
        }),
      ).rejects.toMatchObject({
        campos: { clave: ['La contraseña debe tener al menos 20 caracteres.'] },
      });

      // Una sesión sin actividad desde hace 10 minutos ya venció.
      await tx.session.create({
        data: {
          userId: administracion.id,
          token: 'sin-actividad-hace-10-minutos',
          createdAt: minutosAntes(60),
          updatedAt: minutosAntes(10),
          expiresAt: new Date(ahora.getTime() + 10 * 3_600_000),
          ipAddress: '203.0.113.7',
          userAgent: 'Navegador de prueba',
        },
      });
      expect(await cerrarSesionesVencidas(tx, ahora)).toBe(1);

      // Un archivo de dos filas ya supera el máximo.
      const archivo = await contenidoDe(
        archivoCsv([
          'Código;Nombre;Tipo;Código superior;Región',
          'RF-100;Residencia Familiar Concepción;Residencia Familiar;R08;',
          'FAE-200;Programa FAE Talcahuano;Programa FAE;R08;',
        ]),
      );
      await expect(leerArchivoDeUnidades(archivo, tx)).rejects.toMatchObject({
        campos: { archivo: ['El archivo tiene 2 filas: el máximo es 1.'] },
      });

      throw new Deshacer();
    });

    await expect(trabajo).rejects.toBeInstanceOf(Deshacer);
    // Nada quedó confirmado.
    expect(await leerParametrosDeSeguridad()).toMatchObject({
      claveLargoMinimo: 12,
      sesionInactividadMinutos: 30,
    });
    expect(await leerParametrosDeCarga()).toEqual({ maxFilas: 5000 });
  });

  test('L.1 la pantalla agrupa los parámetros por módulo, con su valor y si alguien lo cambió', async () => {
    const acciones = accionesComo(administrador());
    const plazo = await parametro('rendicion.plazo_dias');
    datos(await acciones.editarParametro({ id: plazo.id, version: plazo.version, valor: '45' }));

    const modulos = await listarParametros(administrador());
    expect(modulos.flatMap(({ parametros }) => parametros)).toHaveLength(
      CLAVES_DE_PARAMETRO.length,
    );
    const [rendicion] = modulos;
    expect(rendicion?.nombre).toBe('Rendición de gastos');
    expect(rendicion?.parametros.slice(0, 2)).toEqual([
      expect.objectContaining({
        nombre: 'Plazo para rendir',
        valor: '45 días',
        esInicial: false,
        actualizadoPor: 'Administración de prueba',
      }),
      expect.objectContaining({
        nombre: 'Aviso antes del plazo',
        valor: '5 días',
        esInicial: true,
        actualizadoPor: null,
      }),
    ]);
  });
});

describe('L.4 J.12 catálogos', () => {
  test('L.4 un valor de catálogo desactivado deja de ofrecerse y se conserva en los registros antiguos', async () => {
    const acciones = accionesComo(administrador());
    const extravio = await valor('MOTIVO_BLOQUEO', 'EXTRAVIO');
    const dueno = clienteDueno();
    // Un registro antiguo que usa el valor, como lo hará una tarjeta bloqueada desde T2.2.
    await dueno.$executeRawUnsafe(
      'CREATE TABLE registro_antiguo_de_prueba (id serial PRIMARY KEY, motivo_id uuid NOT NULL REFERENCES item_catalogo (id))',
    );
    try {
      await dueno.$executeRaw`INSERT INTO registro_antiguo_de_prueba (motivo_id) VALUES (${extravio.id}::uuid)`;
      expect(
        (await opcionesDeCatalogo(administrador(), 'admin.catalogos', 'MOTIVO_BLOQUEO')).map(
          ({ etiqueta }) => etiqueta,
        ),
      ).toEqual(['Extravío', 'Robo', 'Revisión administrativa', 'Otro']);

      datos(
        await acciones.cambiarEstadoDeValor({
          id: extravio.id,
          version: extravio.version,
          activo: false,
        }),
      );

      // Ya no se ofrece para un registro nuevo.
      expect(
        (await opcionesDeCatalogo(administrador(), 'admin.catalogos', 'MOTIVO_BLOQUEO')).map(
          ({ etiqueta }) => etiqueta,
        ),
      ).toEqual(['Robo', 'Revisión administrativa', 'Otro']);
      // El registro antiguo lo conserva, y al editarlo se le ofrece marcado como desactivado.
      expect(
        await dueno.$queryRaw`SELECT i.codigo, i.nombre, i.activo FROM registro_antiguo_de_prueba r JOIN item_catalogo i ON i.id = r.motivo_id`,
      ).toEqual([{ codigo: 'EXTRAVIO', nombre: 'Extravío', activo: false }]);
      expect(
        await opcionesDeCatalogo(administrador(), 'admin.catalogos', 'MOTIVO_BLOQUEO', extravio.id),
      ).toEqual([
        { valor: extravio.id, etiqueta: 'Extravío (desactivado)' },
        expect.objectContaining({ etiqueta: 'Robo' }),
        expect.objectContaining({ etiqueta: 'Revisión administrativa' }),
        expect.objectContaining({ etiqueta: 'Otro' }),
      ]);
      // La plataforma no puede borrar un valor: solo desactivarlo.
      await expect(db.$executeRawUnsafe('DELETE FROM item_catalogo')).rejects.toThrow(
        /permission denied for table/,
      );

      // Su ficha y su historial lo muestran; al reactivarlo, se ofrece de nuevo.
      expect(await obtenerValorDeCatalogo(administrador(), extravio.id)).toMatchObject({
        nombre: 'Extravío',
        activo: false,
        catalogo: { clave: 'MOTIVO_BLOQUEO', nombre: 'Motivos de bloqueo' },
      });
      datos(await acciones.cambiarEstadoDeValor({ id: extravio.id, version: 1, activo: true }));
      expect(
        await opcionesDeCatalogo(administrador(), 'admin.catalogos', 'MOTIVO_BLOQUEO'),
      ).toHaveLength(4);
      const eventos = await historialDeValorDeCatalogo(administrador(), extravio.id, historial());
      expect(eventos?.filas.map((fila) => fila.descripcion)).toEqual([
        'Reactivó el valor «Extravío» del catálogo «Motivos de bloqueo»',
        'Desactivó el valor «Extravío» del catálogo «Motivos de bloqueo»',
      ]);
    } finally {
      await dueno.$executeRawUnsafe('DROP TABLE IF EXISTS registro_antiguo_de_prueba');
    }
  });

  test('L.4 J.12 agrega un valor con código y nombre que no se repiten en su catálogo', async () => {
    const acciones = accionesComo(administrador());
    const categorias = await catalogo('CATEGORIA_GASTO');
    const { id } = datos(
      await acciones.crearValorDeCatalogo({
        catalogoId: categorias.id,
        codigo: 'transporte',
        nombre: 'Transporte',
        orden: 60,
      }),
    );
    expect(await db.itemCatalogo.findUniqueOrThrow({ where: { id } })).toMatchObject({
      codigo: 'TRANSPORTE',
      nombre: 'Transporte',
      orden: 60,
      activo: true,
      esSistema: false,
      creadoPorId: administracion.id,
    });
    expect(await eventosDe('ItemCatalogo', id)).toEqual([
      expect.objectContaining({
        modulo: 'catalogos',
        accion: 'CREAR',
        resultado: 'OK',
        entidadFolio: 'CATEGORIA_GASTO · TRANSPORTE',
        descripcion: 'Agregó el valor «Transporte» al catálogo «Categorías de gasto»',
      }),
    ]);

    const crear = (entrada: Record<string, unknown>) =>
      acciones.crearValorDeCatalogo({ catalogoId: categorias.id, orden: 70, ...entrada });
    expect(rechazo(await crear({ codigo: 'TRANSPORTE', nombre: 'Locomoción' })).campos).toEqual({
      codigo: ['Ya existe un valor con este código en el catálogo.'],
    });
    expect(rechazo(await crear({ codigo: 'LOCOMOCION', nombre: 'TRANSPORTE' })).campos).toEqual({
      nombre: ['Ya existe un valor con este nombre en el catálogo.'],
    });
    expect(rechazo(await crear({ codigo: 'con espacios', nombre: 'L', orden: 0 })).campos).toEqual({
      codigo: ['Use de 2 a 40 letras, números, guiones o guiones bajos, sin espacios.'],
      nombre: ['Ingrese un nombre de al menos 2 caracteres.'],
      orden: ['El orden va de 1 a 999.'],
    });

    // El mismo código sirve en otro catálogo.
    const finalidades = await catalogo('FINALIDAD_ASIGNACION');
    datos(
      await acciones.crearValorDeCatalogo({
        catalogoId: finalidades.id,
        codigo: 'TRANSPORTE',
        nombre: 'Transporte',
        orden: 60,
      }),
    );

    // Un nombre de un valor desactivado tampoco se repite: se reactiva el que existe.
    const robo = await valor('MOTIVO_BLOQUEO', 'ROBO');
    datos(
      await acciones.cambiarEstadoDeValor({ id: robo.id, version: robo.version, activo: false }),
    );
    const { id: motivos } = await catalogo('MOTIVO_BLOQUEO');
    expect(
      rechazo(
        await acciones.crearValorDeCatalogo({
          catalogoId: motivos,
          codigo: 'HURTO',
          nombre: 'robo',
          orden: 50,
        }),
      ).campos,
    ).toEqual({
      nombre: [
        'Ya existe un valor desactivado con este nombre en el catálogo. Reactívelo en lugar de crear otro.',
      ],
    });
  });

  test('L.4 un subestado pertenece a un estado de la tarjeta', async () => {
    const acciones = accionesComo(administrador());
    const { id: catalogoId } = await catalogo('SUBESTADO_TARJETA');
    const crear = (estadoDeLaTarjeta?: string) =>
      acciones.crearValorDeCatalogo({
        catalogoId,
        codigo: 'EN_PERITAJE',
        nombre: 'En peritaje',
        orden: 50,
        ...(estadoDeLaTarjeta === undefined ? {} : { estado: estadoDeLaTarjeta }),
      });
    expect(rechazo(await crear()).campos).toEqual({ estado: ['Elija el estado de la tarjeta.'] });
    expect(rechazo(await crear('PERDIDA')).campos).toEqual({
      estado: ['Elija uno de los estados de la tarjeta.'],
    });
    const { id } = datos(await crear('BLOQUEADA'));
    expect(await db.itemCatalogo.findUniqueOrThrow({ where: { id } })).toMatchObject({
      datos: { estado: 'BLOQUEADA' },
    });
    expect((await subestadosDeTarjeta(administrador())).porEstado.get('BLOQUEADA')).toEqual([
      'Extraviada',
      'Robada',
      'Dañada',
      'En peritaje',
    ]);
    expect(await obtenerValorDeCatalogo(administrador(), id)).toMatchObject({
      estado: 'Bloqueada',
    });

    // Los subestados son opcionales: el catálogo puede quedar sin valores activos.
    for (const codigo of ['EN_TRANSITO', 'EXTRAVIADA', 'ROBADA', 'DANADA', 'EN_PERITAJE']) {
      const subestado = await valor('SUBESTADO_TARJETA', codigo);
      datos(
        await acciones.cambiarEstadoDeValor({
          id: subestado.id,
          version: subestado.version,
          activo: false,
        }),
      );
    }
    expect((await subestadosDeTarjeta(administrador())).porEstado.size).toBe(0);
  });

  test('L.4 edita el nombre y el orden; un valor que usa la plataforma y el último activo de un catálogo no se desactivan', async () => {
    const acciones = accionesComo(administrador());
    const alimentacion = await valor('CATEGORIA_GASTO', 'ALIMENTACION');
    datos(
      await acciones.editarValorDeCatalogo({
        id: alimentacion.id,
        version: alimentacion.version,
        nombre: 'Alimentación y bebidas',
        orden: alimentacion.orden,
      }),
    );
    expect(await eventosDe('ItemCatalogo', alimentacion.id)).toEqual([
      expect.objectContaining({
        accion: 'EDITAR',
        descripcion: 'Editó el valor «Alimentación y bebidas» del catálogo «Categorías de gasto»',
        datosAntes: { nombre: 'Alimentación' },
        datosDespues: { nombre: 'Alimentación y bebidas' },
      }),
    ]);
    // Desde la versión anterior, el cambio no se guarda.
    expect(
      rechazo(
        await acciones.editarValorDeCatalogo({
          id: alimentacion.id,
          version: alimentacion.version,
          nombre: 'Comida',
          orden: 5,
        }),
      ).tipo,
    ).toBe('CONFLICTO');

    // Un valor que usa la plataforma se renombra, pero no se desactiva.
    const acta = await valor('TIPO_DOCUMENTAL', 'ACTA');
    expect(
      rechazo(
        await acciones.cambiarEstadoDeValor({ id: acta.id, version: acta.version, activo: false }),
      ),
    ).toMatchObject({
      tipo: 'REGLA_DE_NEGOCIO',
      mensaje: 'La plataforma usa este valor: se puede renombrar, pero no desactivar.',
    });
    datos(
      await acciones.editarValorDeCatalogo({
        id: acta.id,
        version: acta.version,
        nombre: 'Acta de entrega',
        orden: acta.orden,
      }),
    );

    // Un catálogo conserva al menos un valor activo.
    for (const codigo of ['DEPOSITO', 'TRANSFERENCIA', 'DEVOLUCION_DE_TARJETA']) {
      const medio = await valor('MEDIO_REINTEGRO', codigo);
      datos(
        await acciones.cambiarEstadoDeValor({
          id: medio.id,
          version: medio.version,
          activo: false,
        }),
      );
    }
    const otro = await valor('MEDIO_REINTEGRO', 'OTRO');
    expect(
      rechazo(
        await acciones.cambiarEstadoDeValor({ id: otro.id, version: otro.version, activo: false }),
      ),
    ).toMatchObject({
      tipo: 'REGLA_DE_NEGOCIO',
      mensaje:
        'Es el último valor activo del catálogo. Agregue o reactive otro antes de desactivarlo.',
    });
  });

  test('L.4 la pantalla lista los catálogos y los valores de uno, con búsqueda y filtro por estado', async () => {
    const acciones = accionesComo(administrador());
    const robo = await valor('MOTIVO_BLOQUEO', 'ROBO');
    datos(
      await acciones.cambiarEstadoDeValor({ id: robo.id, version: robo.version, activo: false }),
    );

    const usuario = administrador();
    const catalogos = await listarCatalogos(usuario);
    expect(catalogos.map(({ clave }) => clave)).toEqual(CATALOGOS.map(({ clave }) => clave));
    expect(catalogos.find(({ clave }) => clave === 'MOTIVO_BLOQUEO')).toMatchObject({
      nombre: 'Motivos de bloqueo',
      activos: 3,
      total: 4,
    });

    const { id } = await catalogo('MOTIVO_BLOQUEO');
    expect(await obtenerCatalogo(usuario, id)).toMatchObject({ porEstadoDeTarjeta: false });
    // El valor nuevo se propone después del último, aunque esté desactivado: 10, 20, 30, 40 y 50.
    expect(await siguienteOrden(usuario, id)).toBe(50);
    const valores = (busqueda: ParametrosDeBusqueda = {}) =>
      listarValoresDeCatalogo(usuario, id, leerParametrosDeListado(busqueda, LISTADO_DE_VALORES));
    expect((await valores()).filas.map(({ codigo }) => codigo)).toEqual([
      'EXTRAVIO',
      'ROBO',
      'REVISION_ADMINISTRATIVA',
      'OTRO',
    ]);
    expect((await valores({ q: 'revisión' })).filas.map(({ codigo }) => codigo)).toEqual([
      'REVISION_ADMINISTRATIVA',
    ]);
    expect(await valores({ estado: 'desactivados' })).toEqual({
      total: 1,
      filas: [expect.objectContaining({ codigo: 'ROBO', activo: false })],
    });
    expect(
      (await valores({ orden: 'nombre', dir: 'asc' })).filas.map(({ nombre }) => nombre),
    ).toEqual(['Extravío', 'Otro', 'Revisión administrativa', 'Robo']);
  });
});

describe('L.4 estados y transiciones de la tarjeta', () => {
  test('L.4 cambia la etiqueta, el color y la descripción de un estado, y las pantallas usan los nuevos', async () => {
    const acciones = accionesComo(administrador());
    const disponible = await estado('TARJETA', 'DISPONIBLE');
    datos(
      await acciones.editarEstado({
        id: disponible.id,
        version: disponible.version,
        etiqueta: 'Lista para asignar',
        color: 'informacion',
        descripcion: disponible.descripcion,
      }),
    );

    expect(
      (await etiquetasDeEstados(administrador(), 'admin.catalogos', 'TARJETA')).get('DISPONIBLE'),
    ).toEqual({
      etiqueta: 'Lista para asignar',
      tono: 'informacion',
    });
    expect((await listarTransiciones(administrador()))[0]).toMatchObject({
      regla: 'RN-02',
      desde: 'Lista para asignar',
      hacia: 'Asignada',
    });
    expect(await obtenerEstado(administrador(), disponible.id)).toMatchObject({
      etiqueta: 'Lista para asignar',
      etiquetaInicial: 'Disponible',
      nombreDeEntidad: 'Tarjeta',
      actualizadoPor: 'Administración de prueba',
    });
    // La bitácora guarda solo lo que cambió, con el color por su nombre.
    expect(await eventosDe('EstadoConfig', disponible.id)).toEqual([
      expect.objectContaining({
        modulo: 'estados',
        accion: 'EDITAR',
        entidadFolio: 'TARJETA · DISPONIBLE',
        datosAntes: { etiqueta: 'Disponible', color: 'Verde' },
        datosDespues: { etiqueta: 'Lista para asignar', color: 'Azul' },
      }),
    ]);
    const eventos = await historialDeEstado(administrador(), disponible.id, historial());
    expect(eventos?.total).toBe(1);

    // Una etiqueta no se repite en la misma entidad, aunque cambien las mayúsculas.
    const anulada = await estado('TARJETA', 'ANULADA');
    const editarAnulada = (cambios: Record<string, unknown>) =>
      acciones.editarEstado({
        id: anulada.id,
        version: anulada.version,
        etiqueta: anulada.etiqueta,
        color: anulada.color,
        descripcion: anulada.descripcion,
        ...cambios,
      });
    expect(rechazo(await editarAnulada({ etiqueta: 'asignada' })).campos).toEqual({
      etiqueta: ['Otro estado de la misma entidad ya usa esta etiqueta.'],
    });
    expect(rechazo(await editarAnulada({ color: 'morado', etiqueta: 'A' })).campos).toEqual({
      etiqueta: ['Ingrese una etiqueta de al menos 2 caracteres.'],
      color: ['Elija el color.'],
    });
    // En otra entidad, sí.
    const emitida = await estado('ASIGNACION', 'EMITIDA');
    datos(
      await acciones.editarEstado({
        id: emitida.id,
        version: emitida.version,
        etiqueta: 'Asignada',
        color: emitida.color,
        descripcion: emitida.descripcion,
      }),
    );
    const listado = await listarEstados(administrador());
    expect(listado.map(({ entidad, estados }) => [entidad, estados.length])).toEqual(
      Object.entries(ESTADOS_INICIALES).map(([entidad, estados]) => [entidad, estados.length]),
    );
  });

  test('L.4 habilita o deshabilita las transiciones manuales, todas en un solo guardado', async () => {
    const acciones = accionesComo(administrador());
    const rn02 = await transicion('DISPONIBLE', 'ASIGNADA');
    const rn06 = await transicion('BLOQUEADA', 'ANULADA');
    expect(
      datos(
        await acciones.editarTransiciones({
          transiciones: [
            { id: rn02.id, version: rn02.version, activa: false, requiereMotivo: true },
            { id: rn06.id, version: rn06.version, activa: false, requiereMotivo: true },
          ],
        }),
      ),
    ).toEqual({ cambios: 2 });

    expect(await transicion('DISPONIBLE', 'ASIGNADA')).toMatchObject({
      activa: false,
      requiereMotivo: true,
      version: 1,
      actualizadoPorId: administracion.id,
    });
    expect(await transicion('BLOQUEADA', 'ANULADA')).toMatchObject({
      activa: false,
      requiereMotivo: true,
      version: 1,
    });
    const eventos = await db.eventoAuditoria.findMany({
      where: { entidadTipo: 'TransicionConfig' },
      orderBy: { id: 'asc' },
    });
    expect(
      eventos.map((evento) => [
        evento.entidadFolio,
        evento.descripcion,
        evento.datosAntes,
        evento.datosDespues,
      ]),
    ).toEqual([
      [
        'RN-02 · DISPONIBLE → ASIGNADA',
        'Editó la transición de la tarjeta RN-02, de «Disponible» a «Asignada»',
        { habilitada: true },
        { habilitada: false },
      ],
      [
        'RN-06 · BLOQUEADA → ANULADA',
        'Editó la transición de la tarjeta RN-06, de «Bloqueada» a «Anulada»',
        { habilitada: true },
        { habilitada: false },
      ],
    ]);
    expect((await historialDeTransiciones(administrador(), historial()))?.total).toBe(2);

    // Una que no cambió no se guarda ni deja evento.
    expect(
      datos(
        await acciones.editarTransiciones({
          transiciones: [{ id: rn02.id, version: 1, activa: false, requiereMotivo: true }],
        }),
      ),
    ).toEqual({ cambios: 0 });
    expect(await transicion('DISPONIBLE', 'ASIGNADA')).toMatchObject({ version: 1 });
  });

  test('L.4 RN-02 RN-06 RN-10 RN-11 RN-12 toda transición manual exige motivo, y el administrador no lo quita', async () => {
    const manuales = await db.transicionConfig.findMany({
      where: { entidad: 'TARJETA', automatica: false },
    });
    expect(manuales).toHaveLength(TRANSICIONES_DE_TARJETA.filter((t) => !t.automatica).length);

    const acciones = accionesComo(administrador());
    for (const manual of manuales) {
      expect(manual, manual.regla).toMatchObject({ motivoObligatorio: true, requiereMotivo: true });
      expect(
        rechazo(
          await acciones.editarTransiciones({
            transiciones: [
              { id: manual.id, version: manual.version, activa: true, requiereMotivo: false },
            ],
          }),
        ),
        manual.regla,
      ).toMatchObject({
        tipo: 'REGLA_DE_NEGOCIO',
        mensaje: expect.stringMatching(
          /^La regla de la transición RN-\d\d, .* exige motivo siempre\.$/,
        ),
      });
    }
    expect(
      rechazo(
        await acciones.editarTransiciones({
          transiciones: [
            {
              id: (await transicion('ASIGNADA', 'REEMITIDA')).id,
              version: 0,
              activa: true,
              requiereMotivo: false,
            },
          ],
        }),
      ).mensaje,
    ).toBe('La regla de la transición RN-10, de «Asignada» a «Reemitida» exige motivo siempre.');
    expect(
      await db.transicionConfig.count({ where: { requiereMotivo: false, automatica: false } }),
    ).toBe(0);
  });

  test('L.4 una transición automática no se edita y una que exige motivo por regla lo exige siempre', async () => {
    const acciones = accionesComo(administrador());
    const rn07 = await transicion('DISPONIBLE', 'VENCIDA');
    expect(
      rechazo(
        await acciones.editarTransiciones({
          transiciones: [
            { id: rn07.id, version: rn07.version, activa: false, requiereMotivo: false },
          ],
        }),
      ),
    ).toMatchObject({
      tipo: 'REGLA_DE_NEGOCIO',
      mensaje:
        'La transición RN-07, de «Disponible» a «Vencida» la hace la plataforma: siempre está habilitada y no se edita.',
    });

    const rn03 = await transicion('DISPONIBLE', 'ANULADA');
    expect(
      rechazo(
        await acciones.editarTransiciones({
          transiciones: [
            { id: rn03.id, version: rn03.version, activa: true, requiereMotivo: false },
          ],
        }),
      ),
    ).toMatchObject({
      tipo: 'REGLA_DE_NEGOCIO',
      mensaje: 'La regla de la transición RN-03, de «Disponible» a «Anulada» exige motivo siempre.',
    });
    // Sí se puede deshabilitar, y sigue exigiendo motivo.
    datos(
      await acciones.editarTransiciones({
        transiciones: [{ id: rn03.id, version: rn03.version, activa: false, requiereMotivo: true }],
      }),
    );

    // La base también lo impide, aunque alguien salte la plataforma.
    await expect(
      db.transicionConfig.update({ where: { id: rn07.id }, data: { activa: false } }),
    ).rejects.toThrow(/transicion_config_automatica_habilitada/);
    await expect(
      db.transicionConfig.update({ where: { id: rn03.id }, data: { requiereMotivo: false } }),
    ).rejects.toThrow(/transicion_config_motivo_por_regla/);
  });

  test('L.4 si otra persona cambió una de las transiciones, no se guarda ninguna', async () => {
    const acciones = accionesComo(administrador());
    const rn02 = await transicion('DISPONIBLE', 'ASIGNADA');
    const rn06 = await transicion('BLOQUEADA', 'ANULADA');
    datos(
      await acciones.editarTransiciones({
        transiciones: [{ id: rn06.id, version: rn06.version, activa: false, requiereMotivo: true }],
      }),
    );

    expect(
      rechazo(
        await acciones.editarTransiciones({
          transiciones: [
            { id: rn02.id, version: rn02.version, activa: false, requiereMotivo: true },
            { id: rn06.id, version: rn06.version, activa: true, requiereMotivo: true },
          ],
        }),
      ).tipo,
    ).toBe('CONFLICTO');
    expect(await transicion('DISPONIBLE', 'ASIGNADA')).toMatchObject({ activa: true, version: 0 });

    expect(
      rechazo(
        await acciones.editarTransiciones({
          transiciones: [
            { id: rn02.id, version: 0, activa: false, requiereMotivo: true },
            { id: rn02.id, version: 0, activa: true, requiereMotivo: true },
          ],
        }),
      ).campos,
    ).toEqual({
      transiciones: ['Hay transiciones repetidas. Recargue la página e intente de nuevo.'],
    });
  });
});

describe('L.4 L.1 J.12 permiso y alcance', () => {
  /** Una entrada válida para cada acción de configuración. */
  async function entradas() {
    const categorias = await catalogo('CATEGORIA_GASTO');
    const alimentacion = await valor('CATEGORIA_GASTO', 'ALIMENTACION');
    const robo = await valor('MOTIVO_BLOQUEO', 'ROBO');
    const disponible = await estado('TARJETA', 'DISPONIBLE');
    const rn02 = await transicion('DISPONIBLE', 'ASIGNADA');
    const plazo = await parametro('rendicion.plazo_dias');
    return {
      crearValorDeCatalogo: {
        catalogoId: categorias.id,
        codigo: 'TRANSPORTE',
        nombre: 'Transporte',
        orden: 60,
      },
      editarValorDeCatalogo: {
        id: alimentacion.id,
        version: alimentacion.version,
        nombre: 'Comida',
        orden: 10,
      },
      cambiarEstadoDeValor: { id: robo.id, version: robo.version, activo: false },
      editarEstado: {
        id: disponible.id,
        version: disponible.version,
        etiqueta: 'Libre',
        color: 'exito',
        descripcion: '',
      },
      editarTransiciones: {
        transiciones: [{ id: rn02.id, version: rn02.version, activa: false, requiereMotivo: true }],
      },
      editarParametro: { id: plazo.id, version: plazo.version, valor: '20' },
    } as const;
  }

  /** Nada cambió: ninguna fila subió de versión ni hay eventos correctos. */
  async function sinCambios() {
    expect(await db.itemCatalogo.count({ where: { codigo: 'TRANSPORTE' } })).toBe(0);
    expect(await db.itemCatalogo.count({ where: { version: { gt: 0 } } })).toBe(0);
    expect(await db.estadoConfig.count({ where: { version: { gt: 0 } } })).toBe(0);
    expect(await db.transicionConfig.count({ where: { version: { gt: 0 } } })).toBe(0);
    expect(await db.parametro.count({ where: { version: { gt: 0 } } })).toBe(0);
    expect(await db.eventoAuditoria.count({ where: { resultado: 'OK' } })).toBe(0);
  }

  test('L.4 L.1 J.12 sin admin.catalogos ni admin.parametros, ninguna acción de configuración se ejecuta', async () => {
    const persona = await crearPersona('Persona de unidades', 'unidades@ejemplo.cl');
    const acciones = accionesComo(contexto(persona, ['admin.unidades', 'admin.usuarios']));
    for (const [nombre, entrada] of Object.entries(await entradas())) {
      const accion = acciones[nombre as keyof Awaited<ReturnType<typeof entradas>>];
      expect(rechazo(await accion(entrada)), nombre).toMatchObject(SIN_PERMISO);
    }
    await sinCambios();
  });

  test('L.4 L.1 J.12 con los permisos solo en una región, las acciones se rechazan y las consultas no muestran nada', async () => {
    const persona = await crearPersona('Administración regional', 'regional@ejemplo.cl');
    const regional = contexto(persona, ['admin.catalogos', 'admin.parametros'], BIOBIO);
    const acciones = accionesComo(regional);
    for (const [nombre, entrada] of Object.entries(await entradas())) {
      const accion = acciones[nombre as keyof Awaited<ReturnType<typeof entradas>>];
      expect(rechazo(await accion(entrada)), nombre).toMatchObject(SIN_PERMISO);
    }
    await sinCambios();

    const { id: catalogoId } = await catalogo('MOTIVO_BLOQUEO');
    const { id: valorId } = await valor('MOTIVO_BLOQUEO', 'ROBO');
    const { id: estadoId } = await estado('TARJETA', 'DISPONIBLE');
    const { id: parametroId } = await parametro('rendicion.plazo_dias');
    expect(await listarCatalogos(regional)).toEqual([]);
    expect(await obtenerCatalogo(regional, catalogoId)).toBeNull();
    expect(await siguienteOrden(regional, catalogoId)).toBeNull();
    expect(
      await listarValoresDeCatalogo(
        regional,
        catalogoId,
        leerParametrosDeListado({}, LISTADO_DE_VALORES),
      ),
    ).toEqual({ filas: [], total: 0 });
    expect(await obtenerValorDeCatalogo(regional, valorId)).toBeNull();
    expect(await listarEstados(regional)).toEqual([]);
    expect(await obtenerEstado(regional, estadoId)).toBeNull();
    expect(await listarTransiciones(regional)).toEqual([]);
    expect(await subestadosDeTarjeta(regional)).toEqual({ catalogoId: null, porEstado: new Map() });
    expect(await listarParametros(regional)).toEqual([]);
    expect(await obtenerParametro(regional, parametroId)).toBeNull();
    expect(await historialDeValorDeCatalogo(regional, valorId, historial())).toBeNull();
    expect(await historialDeEstado(regional, estadoId, historial())).toBeNull();
    expect(await historialDeTransiciones(regional, historial())).toBeNull();
    expect(await historialDeParametro(regional, parametroId, historial())).toBeNull();
  });
});

describe('L.1 L.4 copia de lo que define el código', () => {
  test('L.1 L.4 la copia agrega lo que falta, actualiza lo que es del código y no pisa lo que cambió el administrador', async () => {
    // Antes de la prueba, la base recibió la copia completa.
    expect(await db.catalogo.count()).toBe(CATALOGOS.length);
    expect(await db.itemCatalogo.count()).toBe(
      CATALOGOS.reduce((suma, { valores }) => suma + valores.length, 0),
    );
    expect(await db.parametro.count()).toBe(CLAVES_DE_PARAMETRO.length);
    expect(await db.estadoConfig.count()).toBe(Object.values(ESTADOS_INICIALES).flat().length);
    expect(await db.transicionConfig.count()).toBe(TRANSICIONES_DE_TARJETA.length);

    // El administrador cambia lo suyo.
    const acciones = accionesComo(administrador());
    const plazo = await parametro('rendicion.plazo_dias');
    datos(await acciones.editarParametro({ id: plazo.id, version: plazo.version, valor: '20' }));
    const disponible = await estado('TARJETA', 'DISPONIBLE');
    datos(
      await acciones.editarEstado({
        id: disponible.id,
        version: disponible.version,
        etiqueta: 'Libre',
        color: 'informacion',
        descripcion: 'Sin asignar.',
      }),
    );
    const rn02 = await transicion('DISPONIBLE', 'ASIGNADA');
    datos(
      await acciones.editarTransiciones({
        transiciones: [{ id: rn02.id, version: rn02.version, activa: false, requiereMotivo: true }],
      }),
    );
    const robo = await valor('MOTIVO_BLOQUEO', 'ROBO');
    datos(
      await acciones.editarValorDeCatalogo({
        id: robo.id,
        version: robo.version,
        nombre: 'Robo o hurto',
        orden: 15,
      }),
    );
    datos(await acciones.cambiarEstadoDeValor({ id: robo.id, version: 1, activo: false }));

    // Lo del código quedó distinto en la base, como después de cambiar el código; y falta una fila.
    const dueno = clienteDueno();
    await dueno.parametro.update({
      where: { clave: 'rendicion.plazo_dias' },
      data: { nombre: 'Nombre antiguo', descripcion: 'Descripción antigua' },
    });
    await dueno.catalogo.update({
      where: { clave: 'MOTIVO_BLOQUEO' },
      data: { nombre: 'Nombre antiguo' },
    });
    await dueno.$executeRaw`DELETE FROM parametro WHERE clave = 'panel.refresco_segundos'`;

    expect(await db.$transaction((tx) => sincronizarConfiguracion(tx))).toEqual({
      creados: 1,
      actualizados: 2,
    });
    expect(await parametro('rendicion.plazo_dias')).toMatchObject({
      nombre: 'Plazo para rendir',
      descripcion: 'Días corridos para rendir desde la entrega de la tarjeta.',
      valor: 20,
      version: 1,
    });
    expect(await catalogo('MOTIVO_BLOQUEO')).toMatchObject({ nombre: 'Motivos de bloqueo' });
    expect(await parametro('panel.refresco_segundos')).toMatchObject({ valor: 30 });
    expect(await estado('TARJETA', 'DISPONIBLE')).toMatchObject({
      etiqueta: 'Libre',
      color: 'informacion',
      descripcion: 'Sin asignar.',
    });
    expect(await transicion('DISPONIBLE', 'ASIGNADA')).toMatchObject({
      activa: false,
      requiereMotivo: true,
    });
    expect(await valor('MOTIVO_BLOQUEO', 'ROBO')).toMatchObject({
      nombre: 'Robo o hurto',
      orden: 15,
      activo: false,
    });

    // Una segunda copia no encuentra nada que hacer, y nada de esto dejó eventos de la plataforma.
    expect(await db.$transaction((tx) => sincronizarConfiguracion(tx))).toEqual({
      creados: 0,
      actualizados: 0,
    });
    expect(await db.eventoAuditoria.count({ where: { usuarioId: null } })).toBe(0);
  });

  test('L.4 B.4 si una regla del código lo exige, la copia repone lo del administrador, sube la versión y lo deja en la bitácora', async () => {
    // La base quedó como antes de un cambio del código: RN-06 sin motivo obligatorio y sin exigirlo,
    // RN-07 manual y deshabilitada, y el tipo de documento «Acta» sin uso de la plataforma y
    // desactivado.
    const rn06 = await transicion('BLOQUEADA', 'ANULADA');
    const rn07 = await transicion('DISPONIBLE', 'VENCIDA');
    const acta = await valor('TIPO_DOCUMENTAL', 'ACTA');
    const dueno = clienteDueno();
    await dueno.transicionConfig.update({
      where: { id: rn06.id },
      data: { motivoObligatorio: false, requiereMotivo: false },
    });
    await dueno.transicionConfig.update({
      where: { id: rn07.id },
      data: { automatica: false, activa: false },
    });
    await dueno.itemCatalogo.update({
      where: { id: acta.id },
      data: { esSistema: false, activo: false },
    });

    expect(await db.$transaction((tx) => sincronizarConfiguracion(tx))).toEqual({
      creados: 0,
      actualizados: 3,
    });
    expect(await transicion('BLOQUEADA', 'ANULADA')).toMatchObject({
      motivoObligatorio: true,
      requiereMotivo: true,
      version: rn06.version + 1,
      actualizadoPorId: null,
      actualizadoEn: expect.any(Date),
    });
    expect(await transicion('DISPONIBLE', 'VENCIDA')).toMatchObject({
      automatica: true,
      activa: true,
      version: rn07.version + 1,
    });
    expect(await valor('TIPO_DOCUMENTAL', 'ACTA')).toMatchObject({
      esSistema: true,
      activo: true,
      version: acta.version + 1,
    });

    // Cada reposición queda en la bitácora como evento de la plataforma, sin usuario.
    const eventos = await db.eventoAuditoria.findMany({
      where: { usuarioId: null },
      orderBy: { id: 'asc' },
    });
    expect(
      eventos.map((evento) => [
        evento.modulo,
        evento.accion,
        evento.entidadId,
        evento.descripcion,
        evento.datosAntes,
        evento.datosDespues,
        evento.resultado,
      ]),
    ).toEqual([
      [
        'catalogos',
        'CAMBIO_ESTADO',
        acta.id,
        'La plataforma reactivó el valor «Acta» del catálogo «Tipos de documento»: lo usa y no se desactiva',
        { activo: false },
        { activo: true },
        'OK',
      ],
      [
        'estados',
        'EDITAR',
        rn06.id,
        'La plataforma exige motivo en la transición de la tarjeta RN-06, de «Bloqueada» a «Anulada»: su regla lo exige siempre',
        { exigeMotivo: false },
        { exigeMotivo: true },
        'OK',
      ],
      [
        'estados',
        'EDITAR',
        rn07.id,
        'La plataforma habilitó la transición de la tarjeta RN-07, de «Disponible» a «Vencida»: es automática y siempre está habilitada',
        { habilitada: false },
        { habilitada: true },
        'OK',
      ],
    ]);
    expect((await historialDeTransiciones(administrador(), historial()))?.total).toBe(2);
    expect((await historialDeValorDeCatalogo(administrador(), acta.id, historial()))?.total).toBe(
      1,
    );

    // Una segunda copia no encuentra nada que reponer.
    expect(await db.$transaction((tx) => sincronizarConfiguracion(tx))).toEqual({
      creados: 0,
      actualizados: 0,
    });
    expect(await db.eventoAuditoria.count({ where: { usuarioId: null } })).toBe(3);
  });
});
