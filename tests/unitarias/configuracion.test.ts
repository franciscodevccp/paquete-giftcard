import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';

import { describe, expect, test } from 'vitest';

import {
  codigoDeValor,
  esquemaDeEdicionDeEstado,
  esquemaDeEdicionDeValor,
  esquemaDeValorNuevo,
} from '@/lib/configuracion';
import { ENTIDADES_CON_ESTADO, NOMBRES_DE_TONO, TONOS_DE_ESTADO } from '@/lib/estados';
import { CATALOGOS, definicionDeCatalogo } from '@/server/configuracion/catalogos';
import {
  ESTADOS_DE_TARJETA,
  ESTADOS_INICIALES,
  etiquetaInicial,
  TRANSICIONES_DE_TARJETA,
} from '@/server/configuracion/estados';
import {
  definicionDeParametro,
  esValorValido,
  leerValorEscrito,
  MODULOS_DE_PARAMETROS,
  PARAMETROS,
  REGLAS_ENTRE_PARAMETROS,
  textoDelRango,
  textoDelValor,
  valorEnElFormulario,
  type ClaveDeParametro,
  type DefinicionDeParametro,
  type LectorDeValores,
} from '@/server/configuracion/parametros';
import { esClaveDePermiso } from '@/server/permisos/catalogo';

const DOCS_04 = readFileSync('docs/04-modelo-de-datos.md', 'utf8');
const DOCS_05 = readFileSync('docs/05-reglas-de-negocio.md', 'utf8');

/** Texto entre un título y el título siguiente del mismo nivel o superior. */
function seccion(documento: string, titulo: string, siguiente: RegExp): string {
  const desde = documento.indexOf(titulo);
  if (desde < 0) throw new Error(`No está la sección «${titulo}»`);
  const resto = documento.slice(desde + titulo.length);
  const hasta = resto.search(siguiente);
  return hasta < 0 ? resto : resto.slice(0, hasta);
}

/** Filas de las tablas de un texto, como celdas sin espacios a los lados. */
function filas(texto: string): string[][] {
  return texto
    .split('\n')
    .filter((linea) => linea.startsWith('|') && !/^\|\s*-/.test(linea))
    .map((linea) =>
      linea
        .split('|')
        .slice(1, -1)
        .map((celda) => celda.trim()),
    );
}

/** Códigos escritos entre comillas invertidas: «`DISPONIBLE`, `ASIGNADA`». */
function codigos(texto: string): string[] {
  return [...texto.matchAll(/`([A-Z_]+)`/g)].map(([, codigo = '']) => codigo);
}

function sinTildes(texto: string): string {
  return texto.normalize('NFD').replace(/\p{Diacritic}/gu, '');
}

const DEFINICIONES = Object.entries(PARAMETROS) as [ClaveDeParametro, DefinicionDeParametro][];

describe('L.1 J.12 parámetros', () => {
  /** Tabla de docs/05, sección 11: clave, nombre, valor inicial, tipo y rango, descripción. */
  const tabla = filas(seccion(DOCS_05, '## 11. Parámetros iniciales', /\n## /)).filter(
    ([clave = '']) => clave.startsWith('`'),
  );

  test('L.1 J.12 los parámetros del código son los de docs/05, sección 11, con su nombre, su valor inicial y su rango', () => {
    expect(tabla.map(([clave = '']) => clave.replaceAll('`', ''))).toEqual(
      DEFINICIONES.map(([clave]) => clave),
    );
    for (const [celdaDeClave = '', nombre, inicial = '', rango = ''] of tabla) {
      const clave = celdaDeClave.replaceAll('`', '');
      const definicion = definicionDeParametro(clave);
      if (!definicion) throw new Error(`El código no define ${clave}`);
      expect(definicion.nombre, clave).toBe(nombre);
      switch (definicion.tipo) {
        case 'ENTERO':
          expect(Number(inicial), clave).toBe(definicion.inicial);
          // «Número entero, de 1 a 5.000 filas.» en la pantalla; «Entero, de 1 a 5.000 filas» en docs/05.
          expect(rango, clave).toContain(
            textoDelRango(definicion).replace('Número entero, ', '').replace(/\.$/, ''),
          );
          break;
        case 'BOOLEANO':
          expect(inicial === 'sí', clave).toBe(definicion.inicial);
          expect(rango, clave).toBe('Sí o no');
          break;
        case 'HORA':
          expect(inicial, clave).toBe(definicion.inicial);
          expect(rango, clave).toMatch(/^Hora/);
          break;
        case 'OPCION':
          expect(sinTildes(inicial).toUpperCase(), clave).toBe(definicion.inicial);
          expect(rango, clave).toMatch(/^Opción/);
          break;
      }
    }
  });

  test('L.1 J.12 cada parámetro pertenece al módulo de su clave, y solo «Datos del beneficiario» no se cambia desde la plataforma', () => {
    for (const [clave, definicion] of DEFINICIONES) {
      expect(clave.split('.')[0], clave).toBe(definicion.modulo);
      expect(MODULOS_DE_PARAMETROS, clave).toHaveProperty(definicion.modulo);
    }
    expect(
      DEFINICIONES.filter(([, definicion]) => definicion.editable === false).map(
        ([clave]) => clave,
      ),
    ).toEqual(['beneficiario.modo']);
  });

  test('L.1 J.12 cada valor inicial es válido para su tipo y su rango, y cumple las reglas entre parámetros', () => {
    for (const [clave, definicion] of DEFINICIONES) {
      expect(esValorValido(definicion, definicion.inicial), clave).toBe(true);
      if (definicion.tipo === 'ENTERO') {
        expect(definicion.minimo, clave).toBeLessThanOrEqual(definicion.maximo);
      }
    }
    const inicial = ((clave: ClaveDeParametro) => PARAMETROS[clave].inicial) as LectorDeValores;
    for (const regla of REGLAS_ENTRE_PARAMETROS) {
      expect(regla.cumple(inicial), regla.mensaje).toBe(true);
      for (const clave of regla.claves) expect(PARAMETROS, regla.mensaje).toHaveProperty([clave]);
    }
  });

  test('L.1 J.12 el valor que muestra el formulario se lee de vuelta como el mismo valor', () => {
    for (const [clave, definicion] of DEFINICIONES) {
      const escrito = valorEnElFormulario(definicion, definicion.inicial);
      expect(leerValorEscrito(definicion, escrito), clave).toEqual({ valor: definicion.inicial });
    }
  });

  test('L.1 J.12 el valor escrito se lee según el tipo del parámetro, con o sin separador de miles', () => {
    const filasPorCarga = PARAMETROS['carga.max_filas'];
    expect(leerValorEscrito(filasPorCarga, '5.000')).toEqual({ valor: 5000 });
    expect(leerValorEscrito(filasPorCarga, ' 2 ')).toEqual({ valor: 2 });
    expect(leerValorEscrito(PARAMETROS['rendicion.permite_parcial'], 'si')).toEqual({
      valor: true,
    });
    expect(leerValorEscrito(PARAMETROS['rendicion.permite_parcial'], 'no')).toEqual({
      valor: false,
    });
    expect(leerValorEscrito(PARAMETROS['soporte.horario_inicio'], '23:59')).toEqual({
      valor: '23:59',
    });
    expect(leerValorEscrito(PARAMETROS['beneficiario.modo'], 'CODIGO')).toEqual({
      valor: 'CODIGO',
    });
  });

  test('L.1 J.12 un valor fuera de rango o de otro tipo se rechaza con un mensaje para el campo', () => {
    const filasPorCarga = PARAMETROS['carga.max_filas'];
    const fueraDeRango = { error: 'Ingrese un valor de 1 a 5.000 filas.' };
    const sinDecimales = { error: 'Ingrese un número entero, sin decimales.' };
    expect(leerValorEscrito(filasPorCarga, '0')).toEqual(fueraDeRango);
    expect(leerValorEscrito(filasPorCarga, '5001')).toEqual(fueraDeRango);
    expect(leerValorEscrito(filasPorCarga, '12,5')).toEqual(sinDecimales);
    expect(leerValorEscrito(filasPorCarga, '12.5')).toEqual(sinDecimales);
    expect(leerValorEscrito(filasPorCarga, '-3')).toEqual(sinDecimales);
    expect(leerValorEscrito(filasPorCarga, 'mil')).toEqual(sinDecimales);
    expect(leerValorEscrito(PARAMETROS['seguridad.clave_largo_minimo'], '8')).toEqual({
      error: 'Ingrese un valor de 12 a 64 caracteres.',
    });
    expect(leerValorEscrito(PARAMETROS['rendicion.permite_parcial'], 'tal vez')).toEqual({
      error: 'Elija sí o no.',
    });
    const hora = { error: 'Ingrese una hora en formato HH:MM, por ejemplo 09:00.' };
    expect(leerValorEscrito(PARAMETROS['soporte.horario_fin'], '9:00')).toEqual(hora);
    expect(leerValorEscrito(PARAMETROS['soporte.horario_fin'], '24:00')).toEqual(hora);
    expect(leerValorEscrito(PARAMETROS['beneficiario.modo'], 'NOMBRE_Y_RUN')).toEqual({
      error: 'Elija una de las opciones.',
    });
  });

  test('L.1 el valor vigente y el rango se muestran en palabras, con su unidad', () => {
    const plazo = PARAMETROS['rendicion.plazo_dias'];
    expect(textoDelValor(plazo, 1)).toBe('1 día');
    expect(textoDelValor(plazo, 30)).toBe('30 días');
    expect(textoDelValor(PARAMETROS['carga.max_filas'], 5000)).toBe('5.000 filas');
    expect(textoDelValor(PARAMETROS['rendicion.permite_parcial'], false)).toBe('No');
    expect(textoDelValor(PARAMETROS['soporte.horario_inicio'], '09:00')).toBe('09:00');
    expect(textoDelValor(PARAMETROS['beneficiario.modo'], 'CODIGO')).toBe(
      'Solo un código interno, sin nombre ni RUN',
    );
    // Un valor que la base guarda mal no se muestra como si fuera válido.
    expect(textoDelValor(plazo, 0)).toBe('(valor no válido)');
    expect(textoDelValor(plazo, '30')).toBe('(valor no válido)');

    expect(textoDelRango(PARAMETROS['seguridad.bloqueo_minutos'])).toBe(
      'Número entero, de 5 a 1.440 minutos.',
    );
    expect(textoDelRango(PARAMETROS['rendicion.permite_parcial'])).toBe('Sí o no.');
    expect(textoDelRango(PARAMETROS['soporte.horario_inicio'])).toBe(
      'Hora en formato HH:MM, de 00:00 a 23:59.',
    );
  });

  test('L.1 una clave que el código no define no tiene definición', () => {
    expect(definicionDeParametro('rendicion.plazo_dias')).toBe(PARAMETROS['rendicion.plazo_dias']);
    for (const clave of ['parametro.que_no_existe', 'toString', '__proto__', 'constructor']) {
      expect(definicionDeParametro(clave), clave).toBeUndefined();
    }
  });
});

describe('L.4 estados y transiciones', () => {
  /** Códigos de los `enum` de estado de docs/04. */
  function codigosDeDocs04(entidad: (typeof ENTIDADES_CON_ESTADO)[number]): string[] {
    switch (entidad) {
      case 'TARJETA':
        return codigos(
          /^`estado`: (.*)$/m.exec(seccion(DOCS_04, '### Tarjeta', /\n##/))?.[1] ?? '',
        );
      case 'ASIGNACION':
      case 'RENDICION':
      case 'GASTO': {
        const titulo = { ASIGNACION: 'Asignacion', RENDICION: 'Rendicion', GASTO: 'Gasto' }[
          entidad
        ];
        const fila = filas(seccion(DOCS_04, `### ${titulo}\n`, /\n##/)).find(
          ([campo]) => campo === '`estado`',
        );
        return codigos(fila?.[2] ?? '');
      }
      case 'TICKET': {
        const fila = filas(DOCS_04).find(([entidad]) => entidad === '`Ticket`');
        return codigos(/`estado` \(([^)]*)\)/.exec(fila?.[1] ?? '')?.[1] ?? '');
      }
    }
  }

  test('L.4 los estados de cada entidad son los códigos de docs/04, con una etiqueta única, un color y una descripción que el formulario acepta', () => {
    for (const entidad of ENTIDADES_CON_ESTADO) {
      const estados = ESTADOS_INICIALES[entidad];
      const esperados = codigosDeDocs04(entidad);
      expect(esperados.length, entidad).toBeGreaterThan(0);
      expect(
        estados.map(({ codigo }) => codigo),
        entidad,
      ).toEqual(esperados);
      const etiquetas = estados.map(({ etiqueta }) => etiqueta.toLocaleLowerCase('es-CL'));
      expect(new Set(etiquetas).size, entidad).toBe(etiquetas.length);
      for (const estado of estados) {
        const edicion = esquemaDeEdicionDeEstado.safeParse({
          id: randomUUID(),
          version: 0,
          ...estado,
        });
        expect(edicion.success, `${entidad} ${estado.codigo}`).toBe(true);
      }
    }
  });

  test('L.4 las etiquetas de los estados de la tarjeta son las de docs/05, sección 1.1', () => {
    const tabla = filas(seccion(DOCS_05, '### 1.1 Estados (C.8)', /\n###? /)).slice(1);
    expect(ESTADOS_INICIALES.TARJETA.map(({ etiqueta }) => etiqueta)).toEqual(
      tabla.map(([etiqueta]) => etiqueta),
    );
    expect(etiquetaInicial('TARJETA', 'BLOQUEADA')).toBe('Bloqueada');
    expect(etiquetaInicial('GASTO', 'EN_REVISION')).toBe('En revisión');
    expect(etiquetaInicial('TARJETA', 'ESTADO_QUE_NO_EXISTE')).toBe('ESTADO_QUE_NO_EXISTE');
  });

  test('L.4 cada color de la etiqueta de estado tiene un nombre en el formulario', () => {
    expect(Object.keys(NOMBRES_DE_TONO).sort()).toEqual([...TONOS_DE_ESTADO].sort());
  });

  test('L.4 RN-02 a RN-12 las transiciones de la tarjeta son las de docs/05, sección 1.2, una por cada par de estados', () => {
    const porEtiqueta = new Map<string, string>(
      ESTADOS_INICIALES.TARJETA.map(({ codigo, etiqueta }) => [etiqueta, codigo]),
    );
    const codigo = (etiqueta: string) => {
      const valor = porEtiqueta.get(etiqueta);
      if (!valor) throw new Error(`Estado desconocido en docs/05: ${etiqueta}`);
      return valor;
    };
    const tabla = filas(seccion(DOCS_05, '### 1.2 Transiciones permitidas', /\n###? /)).filter(
      ([regla = '']) => /^RN-(0[2-9]|1[0-2])$/.test(regla),
    );
    const esperadas = tabla.flatMap(
      ([regla = '', desde = '', hacia = '', accion = '', condiciones = '']) =>
        desde.split(', ').flatMap((origen) =>
          // RN-05 vuelve al estado previo: Disponible o Asignada, los dos orígenes de RN-04.
          (hacia === 'Estado previo' ? ['Disponible', 'Asignada'] : [hacia]).map((destino) => ({
            regla,
            desde: codigo(origen),
            hacia: codigo(destino),
            accion,
            motivoObligatorio: condiciones.includes('Motivo obligatorio'),
          })),
        ),
    );

    const pares = TRANSICIONES_DE_TARJETA.map(({ desde, hacia }) => `${desde}>${hacia}`);
    expect(new Set(pares).size).toBe(pares.length);
    expect(
      TRANSICIONES_DE_TARJETA.map(({ regla, desde, hacia }) => `${regla} ${desde}>${hacia}`).sort(),
    ).toEqual(esperadas.map(({ regla, desde, hacia }) => `${regla} ${desde}>${hacia}`).sort());

    for (const esperada of esperadas) {
      const transicion = TRANSICIONES_DE_TARJETA.find(
        ({ desde, hacia }) => desde === esperada.desde && hacia === esperada.hacia,
      );
      const nombre = `${esperada.regla} ${esperada.desde}>${esperada.hacia}`;
      expect(transicion?.motivoObligatorio === true, nombre).toBe(esperada.motivoObligatorio);
      if (!transicion?.automatica) expect(transicion?.accion, nombre).toBe(esperada.accion);
    }
  });

  test('L.4 RN-07 RN-09 RN-13 las automáticas no exigen permiso, las manuales exigen uno del catálogo y los estados finales no tienen salida', () => {
    for (const transicion of TRANSICIONES_DE_TARJETA) {
      const nombre = `${transicion.regla} ${transicion.desde}>${transicion.hacia}`;
      if (transicion.automatica) {
        expect(transicion.permisoClave, nombre).toBeNull();
        expect(transicion.motivoObligatorio, nombre).toBeUndefined();
      } else {
        expect(esClaveDePermiso(transicion.permisoClave ?? ''), nombre).toBe(true);
        // Una manual o exige motivo por regla o deja que el administrador lo decida.
        expect(
          transicion.motivoObligatorio === true || typeof transicion.requiereMotivo === 'boolean',
          nombre,
        ).toBe(true);
      }
    }
    expect(
      [...new Set(TRANSICIONES_DE_TARJETA.filter((t) => t.automatica).map((t) => t.regla))].sort(),
    ).toEqual(['RN-07', 'RN-09']);
    const finales = ['ANULADA', 'CERRADA'];
    expect(TRANSICIONES_DE_TARJETA.filter(({ desde }) => finales.includes(desde))).toEqual([]);
    expect(ESTADOS_DE_TARJETA).toEqual(expect.arrayContaining(finales));
  });
});

describe('L.4 catálogos', () => {
  /** Tabla «Catálogos iniciales» de docs/04: clave, nombre y valores iniciales, sin el encabezado. */
  const tabla = filas(
    seccion(DOCS_04, '### Catálogos, estados, transiciones y parámetros (T1.7)', /\n##/),
  ).filter(([clave = '']) => /^`[A-Z_]+`$/.test(clave));

  /** «Boleta, Factura (E.5); Acta y Archivo de carga, que usa la plataforma» en grupos de nombres. */
  function grupos(celda: string) {
    return celda.split(';').map((grupo) => ({
      nota: /\(([^)]*)\)/.exec(grupo)?.[1] ?? '',
      deLaPlataforma: grupo.includes('que usa la plataforma'),
      nombres: grupo
        .replace(/\([^)]*\)/g, '')
        .replace(', que usa la plataforma', '')
        .split(/,| y /)
        .map((nombre) => nombre.trim())
        .filter(Boolean),
    }));
  }

  test('L.4 los catálogos del código son los de docs/04, con su nombre y sus valores iniciales', () => {
    expect(tabla.map(([clave = '']) => clave.replaceAll('`', ''))).toEqual(
      CATALOGOS.map(({ clave }) => clave),
    );
    for (const [celdaDeClave = '', nombre, celdaDeValores = ''] of tabla) {
      const clave = celdaDeClave.replaceAll('`', '');
      const catalogo = definicionDeCatalogo(clave);
      if (!catalogo) throw new Error(`El código no define ${clave}`);
      expect(catalogo.nombre, clave).toBe(nombre);
      const deLasBases = grupos(celdaDeValores);
      expect(
        catalogo.valores.map((valor) => valor.nombre),
        clave,
      ).toEqual(deLasBases.flatMap((grupo) => grupo.nombres));
      for (const grupo of deLasBases) {
        for (const nombreDelValor of grupo.nombres) {
          const valor = catalogo.valores.find((candidato) => candidato.nombre === nombreDelValor);
          expect(valor?.esSistema === true, `${clave} ${nombreDelValor}`).toBe(
            grupo.deLaPlataforma,
          );
          if (catalogo.porEstadoDeTarjeta) {
            expect(valor?.estado && etiquetaInicial('TARJETA', valor.estado), nombreDelValor).toBe(
              grupo.nota,
            );
          }
        }
      }
    }
  });

  test('L.4 cada valor inicial cumple las reglas de un valor nuevo: código y nombre válidos y únicos en su catálogo', () => {
    const claves = CATALOGOS.map(({ clave }) => clave);
    expect(new Set(claves).size).toBe(claves.length);
    for (const catalogo of CATALOGOS) {
      const codigosDelCatalogo = catalogo.valores.map(({ codigo }) => codigo);
      const nombres = catalogo.valores.map(({ nombre }) => nombre.toLocaleLowerCase('es-CL'));
      expect(new Set(codigosDelCatalogo).size, catalogo.clave).toBe(codigosDelCatalogo.length);
      expect(new Set(nombres).size, catalogo.clave).toBe(nombres.length);
      for (const valor of catalogo.valores) {
        const nuevo = esquemaDeValorNuevo.safeParse({
          catalogoId: randomUUID(),
          orden: '10',
          ...valor,
        });
        expect(nuevo.success, `${catalogo.clave} ${valor.codigo}`).toBe(true);
        expect(nuevo.data?.codigo, `${catalogo.clave} ${valor.codigo}`).toBe(valor.codigo);
      }
    }
  });

  test('L.4 los subestados pertenecen a un estado de la tarjeta, los demás catálogos no, y solo el de subestados puede quedar vacío', () => {
    for (const catalogo of CATALOGOS) {
      const porEstado = 'porEstadoDeTarjeta' in catalogo && catalogo.porEstadoDeTarjeta === true;
      for (const valor of catalogo.valores) {
        const estado = 'estado' in valor ? valor.estado : undefined;
        if (porEstado) expect(ESTADOS_DE_TARJETA, valor.codigo).toContain(estado);
        else expect(estado, `${catalogo.clave} ${valor.codigo}`).toBeUndefined();
      }
      const opcional = 'opcional' in catalogo && catalogo.opcional === true;
      expect(opcional, catalogo.clave).toBe(catalogo.clave === 'SUBESTADO_TARJETA');
      // Un catálogo que no puede quedar vacío ofrece al menos un valor que el administrador maneja.
      if (!opcional) {
        expect(
          catalogo.valores.some((valor) => !('esSistema' in valor)),
          catalogo.clave,
        ).toBe(true);
      }
    }
    expect(definicionDeCatalogo('CATALOGO_QUE_NO_EXISTE')).toBeUndefined();
  });

  test('L.4 el código de un valor se guarda en mayúsculas, y un código con espacios o muy corto se rechaza', () => {
    expect(codigoDeValor.parse(' prueba-1 ')).toBe('PRUEBA-1');
    expect(codigoDeValor.parse('en_transito')).toBe('EN_TRANSITO');
    for (const codigo of ['A', 'CON ESPACIO', '-INICIO', 'Ñandú', 'X'.repeat(41)]) {
      expect(codigoDeValor.safeParse(codigo).success, codigo).toBe(false);
    }
    const edicion = esquemaDeEdicionDeValor.safeParse({
      id: randomUUID(),
      version: 0,
      nombre: 'Otro',
      orden: '0',
    });
    expect(edicion.error?.issues.map(({ message }) => message)).toEqual([
      'El orden va de 1 a 999.',
    ]);
  });
});
