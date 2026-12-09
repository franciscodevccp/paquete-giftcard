import { randomUUID } from 'node:crypto';

import { expect, test, type Page } from '@playwright/test';
import sharp from 'sharp';

import {
  asignarRolDePrueba,
  correoDePrueba,
  crearUsuarioDePrueba,
  hayBaseLocal,
  MOTIVO_SIN_BASE_LOCAL,
  prepararDocumentosDePrueba,
} from './utilidades/datos';
import { ingresar, sufijoDePrueba } from './utilidades/plataforma';
import { SIN_SESION } from './utilidades/sesion';

/**
 * Almacén de documentos (T4.1: E.4, E.5, I.5, I.7): la carga de un documento en una tarjeta
 * (`POST /api/documentos`), su vista previa y su descarga (`GET /api/documentos/[id]`), pedidas
 * desde la página con la sesión de la persona, como lo harán las pantallas de la rendición (T4.2 y
 * T4.3) y del repositorio (T8.1). Carga una cuenta propia de la prueba con el rol «Gestión
 * nacional», en una tarjeta del Biobío que crea cada corrida y cada perfil; la de otra región es otra
 * cuenta de la prueba, con el rol «Encargado regional» de Ñuble. Con `E2E_URL` se omiten.
 */

const CLAVE = 'clave-de-prueba-larga-e2e';
const MB = 1024 * 1024;
const TIPOS_ACEPTADOS = 'El archivo debe ser una imagen JPEG, PNG o WebP, o un PDF.';

/** Un archivo por cargar: sus bytes, o un relleno de `tamano` bytes que empieza con `encabezado`. */
type Archivo = {
  nombre: string;
  tipo: string;
  bytes?: number[];
  relleno?: { encabezado: string; tamano: number };
};

/**
 * Carga el archivo en la tarjeta desde la página, con `fetch` y un formulario `multipart`, como lo
 * hará la pantalla. Devuelve el estado, el JSON de la respuesta y la huella SHA-256 del archivo.
 */
function cargar(
  page: Page,
  campos: { tarjetaId: string; tipoDocumentalId: string; archivo: Archivo },
): Promise<{ estado: number; cuerpo: unknown; sha256: string }> {
  return page.evaluate(async ({ tarjetaId, tipoDocumentalId, archivo }) => {
    let bytes: Uint8Array<ArrayBuffer>;
    if (archivo.relleno) {
      bytes = new Uint8Array(archivo.relleno.tamano);
      bytes.set(new TextEncoder().encode(archivo.relleno.encabezado));
    } else {
      bytes = new Uint8Array(archivo.bytes ?? []);
    }
    const huella = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes));
    const formulario = new FormData();
    formulario.append('archivo', new File([bytes], archivo.nombre, { type: archivo.tipo }));
    formulario.append('vinculo', 'TARJETA');
    formulario.append('vinculoId', tarjetaId);
    formulario.append('tipoDocumentalId', tipoDocumentalId);
    formulario.append('origen', 'CARGA');
    const respuesta = await fetch('/api/documentos', { method: 'POST', body: formulario });
    return {
      estado: respuesta.status,
      cuerpo: (await respuesta.json()) as unknown,
      sha256: Array.from(huella, (byte) => byte.toString(16).padStart(2, '0')).join(''),
    };
  }, campos);
}

/**
 * Pide la dirección desde la página. Devuelve el estado, las cabeceras, el tamaño, la huella SHA-256
 * y los primeros bytes de la respuesta, y su texto si es pequeña.
 */
function pedir(
  page: Page,
  direccion: string,
): Promise<{
  estado: number;
  cabeceras: Record<string, string>;
  tamano: number;
  sha256: string;
  inicio: number[];
  texto: string;
}> {
  return page.evaluate(async (ruta) => {
    const respuesta = await fetch(ruta);
    const bytes = new Uint8Array(await respuesta.arrayBuffer());
    const huella = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes));
    return {
      estado: respuesta.status,
      cabeceras: Object.fromEntries(respuesta.headers.entries()),
      tamano: bytes.byteLength,
      sha256: Array.from(huella, (byte) => byte.toString(16).padStart(2, '0')).join(''),
      inicio: Array.from(bytes.subarray(0, 4)),
      texto: bytes.byteLength < 64 * 1024 ? new TextDecoder().decode(bytes) : '',
    };
  }, direccion);
}

/** Una foto de boleta de prueba, con la marca del teléfono y la ubicación en sus metadatos. */
async function fotoDeBoleta(): Promise<number[]> {
  const foto = await sharp({
    create: { width: 60, height: 30, channels: 3, background: { r: 240, g: 240, b: 230 } },
  })
    .jpeg()
    .withExif({
      IFD0: { Make: 'TelefonoDePrueba', Model: 'ModeloSecreto' },
      IFD3: { GPSLatitudeRef: 'S', GPSLatitude: '36/1 49/1 37/1' },
    })
    .toBuffer();
  return Array.from(foto);
}

/** Una cuenta propia de la prueba, con el rol «Gestión nacional», y la tarjeta del Biobío. */
function prepararCuentaYTarjeta(perfil: string) {
  const correo = correoDePrueba('documentos', perfil);
  crearUsuarioDePrueba(correo, CLAVE);
  asignarRolDePrueba(correo, 'Gestión nacional');
  return { correo, ...prepararDocumentosDePrueba(sufijoDePrueba(perfil)) };
}

test.describe('E.4 E.5 I.5 I.7 almacén de documentos', () => {
  test.use({ storageState: SIN_SESION });

  test('E.4 E.5 I.5 I.7 carga una boleta y una factura en una tarjeta, las muestra y las descarga, y rechaza un ejecutable renombrado como imagen', async ({
    page,
  }, testInfo) => {
    test.skip(!hayBaseLocal, MOTIVO_SIN_BASE_LOCAL);
    const datos = prepararCuentaYTarjeta(testInfo.project.name);
    await ingresar(page, datos.correo, CLAVE);

    // La foto de la boleta se carga y se guarda sin sus metadatos.
    const boleta = await cargar(page, {
      tarjetaId: datos.tarjetaId,
      tipoDocumentalId: datos.boleta,
      archivo: {
        nombre: 'boleta de diciembre.jpg',
        tipo: 'image/jpeg',
        bytes: await fotoDeBoleta(),
      },
    });
    expect(boleta).toMatchObject({ estado: 201, cuerpo: { ok: true } });
    const { id } = (boleta.cuerpo as { datos: { id: string } }).datos;

    const vista = await pedir(page, `/api/documentos/${id}?vista`);
    expect(vista.estado).toBe(200);
    expect(vista.cabeceras['content-type']).toBe('image/jpeg');
    expect(vista.cabeceras['content-disposition']).toBe(
      `inline; filename="boleta de diciembre.jpg"; filename*=UTF-8''boleta%20de%20diciembre.jpg`,
    );
    expect(vista.cabeceras['content-security-policy']).toContain("frame-ancestors 'self'");
    expect(vista.cabeceras['x-content-type-options']).toContain('nosniff');
    expect(vista.cabeceras['cache-control']).toContain('no-store');
    expect(vista.inicio.slice(0, 3)).toEqual([0xff, 0xd8, 0xff]);
    expect(vista.texto).not.toContain('ModeloSecreto');
    expect(vista.texto).not.toContain('TelefonoDePrueba');

    const descarga = await pedir(page, `/api/documentos/${id}`);
    expect(descarga.estado).toBe(200);
    expect(descarga.cabeceras['content-disposition']).toMatch(
      /^attachment; filename="boleta de diciembre\.jpg"/,
    );
    expect(descarga.sha256).toBe(vista.sha256);

    // El navegador muestra la vista previa como imagen.
    const navegacion = await page.goto(`/api/documentos/${id}?vista`);
    expect(navegacion?.status()).toBe(200);
    await expect(page.locator('img')).toBeVisible();

    // Una factura en PDF del tamaño máximo del parámetro (10 MB) llega entera y se guarda tal cual.
    const factura = await cargar(page, {
      tarjetaId: datos.tarjetaId,
      tipoDocumentalId: datos.factura,
      archivo: {
        nombre: 'factura 0981.pdf',
        tipo: 'application/pdf',
        relleno: { encabezado: '%PDF-1.4\n', tamano: 10 * MB },
      },
    });
    expect(factura).toMatchObject({ estado: 201, cuerpo: { ok: true } });
    const facturaId = (factura.cuerpo as { datos: { id: string } }).datos.id;
    const facturaDescargada = await pedir(page, `/api/documentos/${facturaId}`);
    expect(facturaDescargada).toMatchObject({
      estado: 200,
      tamano: 10 * MB,
      sha256: factura.sha256,
    });
    expect(facturaDescargada.cabeceras['content-type']).toBe('application/pdf');

    // Un ejecutable con nombre de imagen se rechaza por su contenido.
    const ejecutable = Array.from({ length: 512 }, (_, posicion) => [0x4d, 0x5a][posicion] ?? 0);
    expect(
      await cargar(page, {
        tarjetaId: datos.tarjetaId,
        tipoDocumentalId: datos.boleta,
        archivo: { nombre: 'boleta.jpg', tipo: 'image/jpeg', bytes: ejecutable },
      }),
    ).toMatchObject({
      estado: 400,
      cuerpo: {
        ok: false,
        error: { tipo: 'VALIDACION', campos: { archivo: [TIPOS_ACEPTADOS] } },
      },
    });

    // Más pesado que el máximo que admite la plataforma: se rechaza antes de leerlo.
    expect(
      await cargar(page, {
        tarjetaId: datos.tarjetaId,
        tipoDocumentalId: datos.factura,
        archivo: {
          nombre: 'enorme.pdf',
          tipo: 'application/pdf',
          relleno: { encabezado: '%PDF-1.4\n', tamano: 21 * MB },
        },
      }),
    ).toMatchObject({
      estado: 413,
      cuerpo: {
        ok: false,
        error: {
          mensaje: 'El archivo pesa más de lo que admite la plataforma. Elija uno más liviano.',
        },
      },
    });

    // Una carga pedida desde otro sitio se rechaza, aunque lleve la sesión.
    const deOtroSitio = await page.request.post('/api/documentos', {
      headers: { 'Sec-Fetch-Site': 'cross-site' },
      multipart: { vinculo: 'TARJETA', vinculoId: datos.tarjetaId },
    });
    expect(deOtroSitio.status()).toBe(403);
    expect(await deOtroSitio.text()).toBe(
      'La carga de documentos solo se pide desde la plataforma.\n',
    );
  });

  test('I.7 RN-103 un usuario de otra región no puede abrir el archivo aunque conozca su dirección', async ({
    page,
  }, testInfo) => {
    test.skip(!hayBaseLocal, MOTIVO_SIN_BASE_LOCAL);
    const datos = prepararCuentaYTarjeta(testInfo.project.name);
    const deNuble = correoDePrueba('documentos-nuble', testInfo.project.name);
    crearUsuarioDePrueba(deNuble, CLAVE);
    asignarRolDePrueba(deNuble, 'Encargado regional', 'R16');

    await ingresar(page, datos.correo, CLAVE);
    const factura = await cargar(page, {
      tarjetaId: datos.tarjetaId,
      tipoDocumentalId: datos.factura,
      archivo: {
        nombre: 'factura.pdf',
        tipo: 'application/pdf',
        relleno: { encabezado: '%PDF-1.4\n', tamano: 2048 },
      },
    });
    expect(factura).toMatchObject({ estado: 201, cuerpo: { ok: true } });
    const { id } = (factura.cuerpo as { datos: { id: string } }).datos;
    expect((await pedir(page, `/api/documentos/${id}?vista`)).estado).toBe(200);

    // Con la cuenta de Ñuble, la misma dirección responde como un documento que no existe.
    await page.context().clearCookies();
    await ingresar(page, deNuble, CLAVE);
    for (const direccion of [
      `/api/documentos/${id}?vista`,
      `/api/documentos/${id}`,
      `/api/documentos/${randomUUID()}`,
    ]) {
      const respuesta = await pedir(page, direccion);
      expect(respuesta.estado, direccion).toBe(404);
      expect(respuesta.texto, direccion).toMatch(
        /^No encontramos lo que busca\.\nCódigo de referencia: /,
      );
    }
    const navegacion = await page.goto(`/api/documentos/${id}?vista`);
    expect(navegacion?.status()).toBe(404);
    await expect(page.getByText('No encontramos lo que busca.')).toBeVisible();
  });
});
