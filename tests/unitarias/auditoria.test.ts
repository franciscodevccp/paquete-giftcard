import { describe, expect, test } from 'vitest';

import {
  cambiosDelEvento,
  describirDetalleDeAcceso,
  describirFiltrosDeAccesos,
  describirFiltrosDeLaBitacora,
  fichaDelRegistro,
  nombreDe,
  nombreDelRegistro,
  opcionesDe,
  RESULTADOS_DEL_EVENTO,
  textoDelValor,
} from '@/lib/auditoria';
import {
  aJson,
  calcularHuella,
  jsonCanonico,
  type ContenidoDeEvento,
} from '@/server/auditoria/huella';

/** Un evento conocido. Su huella se calculó también fuera de la plataforma, con Python. */
const CONTENIDO: ContenidoDeEvento = {
  fecha: new Date('2026-12-02T13:00:00.000Z'),
  usuarioId: '0193a5b2-0000-7000-8000-000000000001',
  usuarioNombre: 'Ana Pérez Soto',
  rolNombre: 'Administrador de plataforma',
  modulo: 'unidades',
  accion: 'EDITAR',
  entidadTipo: 'UnidadOrganizacional',
  entidadId: '0193a5b2-0000-7000-8000-000000000002',
  entidadFolio: 'RF-10',
  descripcion: 'Editó la unidad «Residencia Familiar Los Aromos» (RF-10)',
  datosAntes: { nombre: 'Residencia Familiar Los Aromos' },
  datosDespues: { nombre: 'Residencia Familiar Los Aromos Norte' },
  resultado: 'OK',
  ip: '203.0.113.7',
  agenteUsuario: 'Navegador de prueba',
};

describe('J.13 huellas de la bitácora', () => {
  test('J.13 la huella de un evento conocido no cambia, y se puede recalcular con cualquier herramienta de SHA-256', () => {
    expect(calcularHuella(CONTENIDO, null)).toBe(
      '73a89515a68f2aa27b2c8d20433dd9e72980546b738c75ea137328b8b6f56423',
    );
    expect(calcularHuella(CONTENIDO, 'a'.repeat(64))).toBe(
      '368f641caae8e121f0f079dd9cc4816d3292538f04dafde6e13b403b2e6ebd21',
    );
  });

  test('J.13 cambiar cualquier campo o la huella anterior cambia la huella, y el orden de las claves no', () => {
    const original = calcularHuella(CONTENIDO, null);
    const cambios: Partial<ContenidoDeEvento>[] = [
      { fecha: new Date('2026-12-02T13:00:00.001Z') },
      { usuarioNombre: 'Ana Perez Soto' },
      { accion: 'CREAR' },
      { entidadFolio: 'RF-11' },
      { descripcion: `${CONTENIDO.descripcion}.` },
      { datosDespues: { nombre: 'Residencia Familiar Los Aromos Sur' } },
      { datosAntes: null },
      { resultado: 'DENEGADO' },
      { ip: null },
    ];
    for (const cambio of cambios) {
      expect(calcularHuella({ ...CONTENIDO, ...cambio }, null), JSON.stringify(cambio)).not.toBe(
        original,
      );
    }
    expect(calcularHuella(CONTENIDO, 'b'.repeat(64))).not.toBe(original);
    expect(
      calcularHuella({ ...CONTENIDO, datosDespues: { b: 2, a: [1, { d: null, c: 'x' }] } }, null),
    ).toBe(
      calcularHuella({ ...CONTENIDO, datosDespues: { a: [1, { c: 'x', d: null }], b: 2 } }, null),
    );
  });

  test('J.13 el JSON canónico ordena las claves, no deja espacios y guarda las fechas como texto ISO', () => {
    expect(jsonCanonico({ b: 1, a: [true, null, 'x'], c: { z: 'ñ', y: 1.5 } })).toBe(
      '{"a":[true,null,"x"],"b":1,"c":{"y":1.5,"z":"ñ"}}',
    );
    expect(
      aJson({ fecha: new Date('2026-12-02T13:00:00Z'), vacio: undefined, lista: [1] }),
    ).toEqual({
      fecha: '2026-12-02T13:00:00.000Z',
      lista: [1],
    });
    expect(aJson(undefined)).toBeNull();
  });
});

describe('B.3 B.4 textos de la auditoría', () => {
  test('B.4 los valores de un evento se muestran en palabras y en hora de Chile', () => {
    expect(textoDelValor(null)).toBe('(vacío)');
    expect(textoDelValor('')).toBe('(vacío)');
    expect(textoDelValor(true)).toBe('Sí');
    expect(textoDelValor(false)).toBe('No');
    expect(textoDelValor(5000)).toBe('5000');
    expect(textoDelValor([])).toBe('(ninguno)');
    expect(textoDelValor(['tarjetas.ver', 'reportes.ver'])).toBe('tarjetas.ver, reportes.ver');
    expect(textoDelValor('2026-12-02T13:00:00.000Z')).toBe('02-12-2026 10:00');
    expect(textoDelValor({ nombre: 'Residencia', activa: false, otroCampo: 'x' })).toBe(
      'Nombre: Residencia; Activa: No; otroCampo: x',
    );
  });

  test('B.4 los cambios de un evento listan cada campo con su valor anterior y su valor nuevo', () => {
    expect(
      cambiosDelEvento(
        { nombre: 'Los Aromos', activa: true },
        { nombre: 'Los Aromos Norte', codigo: 'RF-1' },
      ),
    ).toEqual([
      { campo: 'Nombre', antes: 'Los Aromos', despues: 'Los Aromos Norte' },
      { campo: 'Activa', antes: 'Sí', despues: '(vacío)' },
      { campo: 'Código', antes: '(vacío)', despues: 'RF-1' },
    ]);
    expect(cambiosDelEvento(null, null)).toEqual([]);
    expect(cambiosDelEvento(['lista'], 'texto')).toEqual([]);
  });

  test('B.4 cada dato que guardan los eventos se muestra con su nombre, no con su clave', () => {
    // Las claves que guardan hoy los servicios en los datos anteriores y nuevos de un evento.
    const claves = [
      ...['nombre', 'codigo', 'tipo', 'superior', 'descripcion', 'permisos', 'activa', 'activo'],
      ...['correo', 'cargo', 'unidad', 'estado', 'motivo', 'rol', 'alcance', 'usuario'],
      ...['vigenteHasta', 'debeCambiarClave', 'bloqueadoHasta', 'filas', 'filtros', 'formato'],
      ...['catalogo', 'orden', 'etiqueta', 'color', 'habilitada', 'exigeMotivo', 'valor'],
      ...['unidadSuperior', 'regionCodigo', 'rut', 'razonSocial', 'nombreFantasia'],
      ...['tipoDeOrigen', 'numero', 'fecha', 'montoTotal', 'subtitulo', 'item', 'asignacion'],
      ...['denominacion', 'identificador', 'proveedor', 'origen', 'montoInicial', 'imputacion'],
      ...['cuentaContable', 'fechaAdquisicion', 'fechaVencimiento', 'lote', 'archivo', 'sha256'],
      ...['tarjetasAnuladas', 'subestado', 'detalle', 'folio', 'traspaso', 'unidadDeOrigen'],
      ...['unidadDeDestino', 'entrega', 'recibe', 'observacion', 'unidadCustodia', 'tarjetas'],
      ...['centroDeResponsabilidad', 'responsable', 'finalidad', 'beneficiarios', 'aCargoDe'],
      ...['fechaDeEntrega', 'entregadoPor', 'recibidoPor', 'plazoDeRendicion'],
      ...['recepcionConfirmada', 'documento', 'codigoDeVerificacion', 'huellaDelContenido'],
      ...['verificacion', 'tipoDocumental', 'tipoDeArchivo', 'tamanoEnBytes', 'origenDelArchivo'],
      ...['canalPlataforma', 'canalCorreo', 'alResponsable', 'rolesDestinatarios'],
      'notificaciones',
      ...['titulo', 'nivel', 'categoria'],
      ...['venceRespuesta', 'venceSolucion', 'respuesta', 'solucion'],
      ...['inicio', 'fin', 'fueraDePlazo', 'enHorarioLaboral', 'justificacion', 'autorizadaPor'],
      ...['finalizadaEn', 'mes', 'disponibilidad', 'minutosSinRespuesta', 'minutosEnMantencion'],
      ...[
        'tarjeta',
        'fechaDeUtilizacion',
        'monto',
        'tipoDeDocumento',
        'numeroDeDocumento',
        'gastos',
      ],
      // Respaldos de la rendición (T4.3).
      ...['gasto', 'giroDeLaFoto'],
      ...['prioridad', 'condiciones', 'niveles'],
      ...['preferencias', 'destinatario'],
      ...['archivos', 'documentos', 'huella', 'problemas'],
      // Envío de la rendición (T4.4).
      ...['flujo', 'totalDeclarado', 'saldoNoUtilizadoDeclarado'],
      ...['baseAnterior', 'minutosDeMedicion', 'informesDeDisponibilidad', 'archivosBorrados'],
    ];
    const campos = cambiosDelEvento(Object.fromEntries(claves.map((clave) => [clave, 'x'])), {});
    expect(campos).toHaveLength(claves.length);
    expect(campos.filter(({ campo }) => claves.includes(campo))).toEqual([]);
    expect(
      cambiosDelEvento(
        { montoInicial: 50_000, unidadDeOrigen: 'R08 · Dirección Regional del Biobío' },
        { montoInicial: 60_000, centroDeResponsabilidad: 'CR-041 · Residencia Familiar RF-041' },
      ),
    ).toEqual([
      { campo: 'Monto asignado', antes: '50000', despues: '60000' },
      {
        campo: 'Unidad de origen',
        antes: 'R08 · Dirección Regional del Biobío',
        despues: '(vacío)',
      },
      {
        campo: 'Centro de responsabilidad',
        antes: '(vacío)',
        despues: 'CR-041 · Residencia Familiar RF-041',
      },
    ]);
  });

  test('B.4 RN-127 los filtros de una exportación se describen con las palabras de la pantalla', () => {
    expect(
      describirFiltrosDeLaBitacora({
        busqueda: 'ana',
        filtros: {
          modulo: 'unidades',
          accion: 'CAMBIO_ESTADO',
          registro: 'RF-1',
          resultado: 'DENEGADO',
          desde: '2026-12-01',
          hasta: '2026-12-02',
        },
      }),
    ).toEqual([
      'Usuario: ana',
      'Módulo: Unidades organizacionales',
      'Acción: Cambio de estado',
      'Registro: RF-1',
      'Resultado: Denegado',
      'Desde: 01-12-2026',
      'Hasta: 02-12-2026',
    ]);
    expect(describirFiltrosDeLaBitacora({ busqueda: '', filtros: {} })).toEqual([]);
    expect(
      describirFiltrosDeAccesos({ busqueda: '', filtros: { evento: 'INGRESO_FALLIDO' } }),
    ).toEqual(['Evento: Intento fallido']);
  });

  test('B.3 el detalle de un acceso se describe sin datos técnicos', () => {
    expect(describirDetalleDeAcceso({ motivo: 'CREDENCIALES', intento: 3 })).toBe(
      'correo o contraseña incorrectos, intento 3',
    );
    expect(describirDetalleDeAcceso({ minutos: 15 })).toBe('por 15 minutos');
    expect(describirDetalleDeAcceso({ medio: 'ADMINISTRADOR', sesiones: 2 })).toBe(
      'por el administrador, 2 sesiones',
    );
    expect(describirDetalleDeAcceso(null)).toBe('');
    expect(describirDetalleDeAcceso('texto')).toBe('');
  });

  test('B.4 cada registro de un evento tiene su nombre, y su ficha si la tiene', () => {
    expect(nombreDelRegistro('UnidadOrganizacional')).toBe('Unidad organizacional');
    expect(nombreDelRegistro('Tarjeta')).toBe('Tarjeta');
    expect(fichaDelRegistro('Usuario', 'abc')).toBe('/administracion/usuarios/abc');
    expect(fichaDelRegistro('Rol', 'a/b')).toBe('/administracion/roles/a%2Fb');
    expect(fichaDelRegistro('UsuarioRol', 'abc')).toBeNull();
    expect(fichaDelRegistro('Desconocido', 'abc')).toBeNull();
    expect(nombreDe(RESULTADOS_DEL_EVENTO, 'OK')).toBe('Correcto');
    expect(nombreDe(RESULTADOS_DEL_EVENTO, 'OTRO')).toBe('OTRO');
    expect(opcionesDe(RESULTADOS_DEL_EVENTO)).toEqual([
      { valor: 'OK', etiqueta: 'Correcto' },
      { valor: 'DENEGADO', etiqueta: 'Denegado' },
      { valor: 'ERROR', etiqueta: 'Error' },
    ]);
  });
});
