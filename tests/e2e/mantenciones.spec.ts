import { readFileSync } from 'node:fs';

import { expect, test, type Page } from '@playwright/test';

import { fechaYHoraDeChileParaCampo } from '../../src/lib/fechas';
import {
  hayBaseLocal,
  mesSinInforme,
  MOTIVO_SIN_BASE_LOCAL,
  prepararAvisoEnCurso,
  retirarAvisoDePrueba,
} from './utilidades/datos';
import { elegir, ingresar, sinDesbordeHorizontal, sufijoDePrueba } from './utilidades/plataforma';
import { credencialesDePrueba, MOTIVO_SIN_CREDENCIALES, SIN_SESION } from './utilidades/sesion';

/**
 * Avisos de mantención y disponibilidad (T10.3: K.14 a K.17; RN-122 y RN-123). El administrador de
 * la semilla publica un aviso con menos de 48 horas de anticipación y lo justifica, la franja lo
 * muestra dentro de la plataforma y antes de ingresar, y el aviso se autoriza y se cancela; una
 * mantención en curso muestra su término estimado y se finaliza; y la disponibilidad del servicio
 * genera el informe de un mes y lo descarga en PDF. Cada aviso de la prueba sale de la franja al
 * terminar, aunque la prueba falle. Los informes no se borran: cada corrida genera el de un mes libre
 * de un año lejano, distinto en cada perfil. Con `E2E_URL` se omiten.
 */

const UNA_HORA = 60 * 60 * 1000;

/** Año desde el que cada perfil toma meses sin informe, para que dos perfiles no tomen el mismo. */
const ANIO_DE_INFORMES: Record<string, number> = { escritorio: 2000, android: 2007, iphone: 2014 };

const NOMBRES_DE_MES = [
  'Enero',
  'Febrero',
  'Marzo',
  'Abril',
  'Mayo',
  'Junio',
  'Julio',
  'Agosto',
  'Septiembre',
  'Octubre',
  'Noviembre',
  'Diciembre',
];

/** «2000-03» → «Marzo de 2000», como lo muestra la plataforma. */
function nombreDelMes(mes: string): string {
  const [anio, numero] = mes.split('-');
  return `${NOMBRES_DE_MES[Number(numero) - 1]} de ${anio}`;
}

/** Cierra la sesión cuando los avisos ya no tapan la barra superior del teléfono. */
async function cerrarSesion(page: Page): Promise<void> {
  await expect(page.locator('[data-sonner-toast]')).toHaveCount(0, { timeout: 15_000 });
  await page.getByRole('banner').getByRole('button', { name: 'Cerrar sesión' }).click();
  await expect(page).toHaveURL(/\/ingresar$/);
}

function franja(page: Page) {
  return page.getByRole('region', { name: 'Avisos de mantención' });
}

test.describe('K.16 K.17 avisos de mantención', () => {
  test.use({ storageState: SIN_SESION });

  test('K.16 K.17 RN-122 RN-123 soporte publica un aviso con menos de 48 horas y lo justifica, la franja lo muestra dentro y fuera de la plataforma, y el aviso se autoriza y se cancela', async ({
    page,
  }, informacion) => {
    test.skip(!hayBaseLocal, MOTIVO_SIN_BASE_LOCAL);
    const credenciales = credencialesDePrueba();
    test.skip(!credenciales, MOTIVO_SIN_CREDENCIALES);
    if (!credenciales) return;
    // Recorrido con la sesión que se cierra y se vuelve a abrir.
    test.slow();
    const sufijo = sufijoDePrueba(informacion.project.name);
    const titulo = `Mantención de prueba ${sufijo}`;
    // Mañana a esta hora y por una hora: menos de 48 horas de anticipación.
    const base = Date.now() + 26 * UNA_HORA;
    const principal = page.getByRole('main');

    await ingresar(page, credenciales.correo, credenciales.clave);
    try {
      // Desde Administración llega a los avisos, y de ahí al formulario.
      await page.goto('/administracion');
      await principal.getByRole('link', { name: /^Avisos de mantención/ }).click();
      await page.waitForURL((url) => url.pathname === '/administracion/avisos');
      await expect(
        page.getByRole('heading', { level: 1, name: 'Avisos de mantención' }),
      ).toBeVisible();
      await principal.getByRole('link', { name: 'Publicar aviso' }).click();
      await page.waitForURL((url) => url.pathname === '/administracion/avisos/nuevo');
      const publicar = principal.getByRole('button', { name: 'Publicar aviso' });
      await expect(publicar).toBeEnabled();
      await page.getByLabel('Título', { exact: true }).fill(titulo);
      await page
        .getByLabel('Mensaje', { exact: true })
        .fill('La plataforma no estará disponible mientras se actualiza su versión.');
      await page
        .getByLabel('Inicio', { exact: true })
        .fill(fechaYHoraDeChileParaCampo(new Date(base)));
      await page
        .getByLabel('Fin', { exact: true })
        .fill(fechaYHoraDeChileParaCampo(new Date(base + UNA_HORA)));
      // El formulario avisa mientras se escribe, y el servidor exige la justificación.
      await expect(principal.getByRole('status')).toContainText(
        'Faltan menos de 48 horas para el inicio: el aviso quedará «Fuera de plazo» y debe justificarlo.',
      );
      await publicar.click();
      await expect(
        principal.getByText(
          /^Explique por qué la mantención se avisa con menos de 48 horas de anticipación/,
        ),
      ).toBeVisible();
      await sinDesbordeHorizontal(page);
      await page
        .getByLabel('Justificación', { exact: true })
        .fill('Corrige una falla de seguridad que no puede esperar al fin de semana.');
      await publicar.click();
      await expect(page.getByText('Se publicó el aviso de mantención.')).toBeVisible({
        timeout: 15_000,
      });
      await page.waitForURL(/\/administracion\/avisos\/[0-9a-f-]+$/);
      await expect(page.getByRole('heading', { level: 1 })).toHaveText(titulo);
      await expect(principal.getByText('Programada', { exact: true })).toBeVisible();
      await expect(principal.getByText('Fuera de plazo', { exact: true })).toBeVisible();
      await expect(principal.getByText('Sin autorización registrada')).toBeVisible();
      const ficha = page.url();
      await sinDesbordeHorizontal(page);

      // La franja lo muestra en toda la plataforma y también antes de ingresar (RN-123).
      await page.goto('/inicio');
      await expect(franja(page)).toContainText(`Mantención programada: ${titulo}`);
      await expect(franja(page)).toContainText(
        'La plataforma no estará disponible mientras se actualiza su versión.',
      );
      await sinDesbordeHorizontal(page);
      await cerrarSesion(page);
      await expect(franja(page)).toContainText(`Mantención programada: ${titulo}`);
      await sinDesbordeHorizontal(page);

      // Registra la autorización del Servicio y lo cancela con motivo.
      await ingresar(page, credenciales.correo, credenciales.clave);
      await page.goto(ficha);
      await principal.getByRole('button', { name: 'Registrar autorización' }).click();
      const autorizacion = page.getByRole('dialog', { name: 'Registrar autorización' });
      await autorizacion
        .getByLabel('Autorizada por', { exact: true })
        .fill('Jefatura de TI del Servicio, correo de hoy');
      await autorizacion.getByRole('button', { name: 'Registrar autorización' }).click();
      await expect(page.getByText('Se registró la autorización de la mantención.')).toBeVisible({
        timeout: 15_000,
      });
      await expect(
        principal.getByText(/^Jefatura de TI del Servicio, correo de hoy \(registrada el/),
      ).toBeVisible();
      await expect(principal.getByRole('button', { name: 'Registrar autorización' })).toHaveCount(
        0,
      );

      await principal.getByRole('button', { name: 'Cancelar aviso' }).click();
      const cancelacion = page.getByRole('dialog', { name: 'Cancelar aviso' });
      await expect(cancelacion).toContainText(`«${titulo}» deja de mostrarse en la franja`);
      await cancelacion
        .getByLabel('Motivo', { exact: true })
        .fill('El proveedor de la nube posterga su ventana de cambios.');
      await cancelacion.getByRole('button', { name: 'Cancelar aviso' }).click();
      await expect(page.getByText('Se canceló el aviso de mantención.')).toBeVisible({
        timeout: 15_000,
      });
      await expect(principal.getByText('Cancelada', { exact: true })).toBeVisible();
      await expect(principal.getByText(/El proveedor de la nube posterga/)).toBeVisible();
      await expect(principal.getByRole('button', { name: 'Cancelar aviso' })).toHaveCount(0);

      // Cancelado, sale de la franja; el listado lo muestra con su estado y sus constancias.
      await page.goto('/inicio');
      await expect(page.getByText(`Mantención programada: ${titulo}`)).toHaveCount(0);
      await page.goto(`/administracion/avisos?q=${encodeURIComponent(sufijo)}`);
      const filas = page.getByRole('table', { name: 'Avisos de mantención' }).getByRole('row');
      await expect(filas).toHaveCount(2);
      await expect(filas.nth(1)).toContainText(titulo);
      await expect(filas.nth(1)).toContainText('Cancelada');
      await expect(filas.nth(1)).toContainText('Fuera de plazo');
      await expect(filas.nth(1)).toContainText('Autorizada');
      await sinDesbordeHorizontal(page);

      // El historial muestra la publicación, la autorización y la cancelación.
      await page.goto(ficha);
      await page
        .getByRole('navigation', { name: 'Secciones de la ficha' })
        .getByRole('link', { name: 'Historial' })
        .click();
      await page.waitForURL((url) => url.pathname.endsWith('/historial'));
      const historial = page
        .getByRole('table', { name: `Historial de ${titulo}` })
        .getByRole('row');
      await expect(historial).toHaveCount(4);
      await expect(historial.nth(1)).toContainText(`Canceló el aviso de mantención «${titulo}»`);
      await expect(historial.nth(2)).toContainText(
        `Registró la autorización del aviso de mantención «${titulo}»`,
      );
      await expect(historial.nth(3)).toContainText(`Publicó el aviso de mantención «${titulo}»`);
      await expect(historial.nth(3)).toContainText('fuera de plazo');
      await sinDesbordeHorizontal(page);
    } finally {
      retirarAvisoDePrueba(credenciales.correo, titulo);
    }
  });
});

test.describe('K.16 RN-123 mantención en curso', () => {
  test('K.16 RN-123 una mantención en curso muestra su término estimado en la franja y en la página de mantención, y soporte la finaliza antes del fin', async ({
    page,
  }, informacion) => {
    test.skip(!hayBaseLocal, MOTIVO_SIN_BASE_LOCAL);
    const credenciales = credencialesDePrueba();
    test.skip(!credenciales, MOTIVO_SIN_CREDENCIALES);
    if (!credenciales) return;
    // Recorre cuatro pantallas, que el servidor de desarrollo compila la primera vez.
    test.slow();
    const titulo = `Mantención en curso ${sufijoDePrueba(informacion.project.name)}`;
    const id = prepararAvisoEnCurso(credenciales.correo, titulo);
    const principal = page.getByRole('main');

    try {
      // La página de mantención muestra la hora estimada de término.
      await page.goto('/mantencion');
      await expect(
        page.getByRole('heading', { level: 1, name: 'La plataforma está en mantención' }),
      ).toBeVisible();
      await expect(
        page.getByText(/^Término estimado: \d{2}-\d{2}-\d{4} \d{2}:\d{2}, hora de Chile/),
      ).toBeVisible();
      await sinDesbordeHorizontal(page);

      await page.goto('/inicio');
      await expect(franja(page)).toContainText(`Mantención en curso: ${titulo}`);
      await expect(franja(page)).toContainText('(término estimado)');

      // La finaliza desde su ficha, con confirmación.
      await page.goto(`/administracion/avisos/${id}`);
      await expect(principal.getByText('En curso', { exact: true })).toBeVisible();
      await principal.getByRole('button', { name: 'Finalizar mantención' }).click();
      const confirmacion = page.getByRole('alertdialog');
      await expect(confirmacion).toContainText(`«${titulo}» termina ahora`);
      await confirmacion.getByRole('button', { name: 'Finalizar mantención' }).click();
      await expect(page.getByText('Se finalizó la mantención.')).toBeVisible({ timeout: 15_000 });
      // La etiqueta del estado y la fila con la hora en que se finalizó.
      await expect(principal.getByText('Finalizada', { exact: true })).toHaveCount(2);
      await expect(principal.getByRole('button', { name: 'Finalizar mantención' })).toHaveCount(0);
      await sinDesbordeHorizontal(page);

      // Finalizada, sale de la franja y la página de mantención vuelve al texto general.
      await page.goto('/inicio');
      await expect(page.getByText(`Mantención en curso: ${titulo}`)).toHaveCount(0);
      await page.goto('/mantencion');
      await expect(page.getByText(`${titulo}.`)).toHaveCount(0);
    } finally {
      retirarAvisoDePrueba(credenciales.correo, titulo);
    }
  });
});

test.describe('K.14 K.15 disponibilidad del servicio', () => {
  test('K.14 K.15 la disponibilidad del servicio muestra el mes en curso, y soporte genera el informe de un mes, lo encuentra con los filtros y lo descarga en PDF', async ({
    page,
  }, informacion) => {
    test.skip(!hayBaseLocal, MOTIVO_SIN_BASE_LOCAL);
    // La primera descarga compila la ruta del PDF en el servidor de desarrollo.
    test.slow();
    const mes = mesSinInforme(ANIO_DE_INFORMES[informacion.project.name] ?? 2000);
    const nombre = nombreDelMes(mes);
    const principal = page.getByRole('main');

    // Desde Soporte llega a la disponibilidad del servicio.
    await page.goto('/soporte');
    await page
      .getByRole('navigation', { name: 'Secciones de Soporte' })
      .getByRole('link', { name: 'Disponibilidad del servicio' })
      .click();
    await page.waitForURL((url) => url.pathname === '/soporte/disponibilidad');
    await expect(
      page.getByRole('heading', { level: 1, name: 'Disponibilidad del servicio' }),
    ).toBeVisible();
    const mesEnCurso = principal.getByRole('region', { name: /^Mes en curso: / });
    await expect(mesEnCurso).toContainText('Meta mensual');
    await expect(mesEnCurso).toContainText('99 %');
    await expect(principal.getByRole('region', { name: 'Mantenciones programadas' })).toBeVisible();
    await sinDesbordeHorizontal(page);

    // Genera el informe del mes; un mes que ya lo tiene se rechaza junto al campo.
    const generar = principal.getByRole('button', { name: 'Generar informe' });
    await expect(generar).toBeEnabled();
    await page.getByLabel('Mes', { exact: true }).fill(mes);
    await generar.click();
    await expect(page.getByText('Se generó el informe de disponibilidad.')).toBeVisible({
      timeout: 15_000,
    });
    await page.getByLabel('Mes', { exact: true }).fill(mes);
    await generar.click();
    await expect(
      principal.getByText(`El informe de ${nombre} ya existe: descárguelo de la lista.`),
    ).toBeVisible();

    // Lo encuentra con el filtro del año: sin respuestas del monitor en ese mes, «Sin medición».
    await elegir(page, 'Año', mes.slice(0, 4));
    await page.waitForURL((url) => url.searchParams.get('anio') === mes.slice(0, 4));
    const fila = page
      .getByRole('table', { name: 'Informes mensuales' })
      .getByRole('row')
      .filter({ hasText: nombre });
    await expect(fila).toHaveCount(1);
    await expect(fila).toContainText('Sin medición');
    await sinDesbordeHorizontal(page);

    const descarga = page.waitForEvent('download');
    await fila.getByRole('button', { name: 'Descargar PDF' }).click();
    const archivo = await descarga;
    expect(archivo.suggestedFilename()).toBe(`informe-de-disponibilidad-${mes}.pdf`);
    const contenido = readFileSync(await archivo.path());
    // Un PDF empieza con «%PDF-».
    expect(contenido.subarray(0, 5).toString('latin1')).toBe('%PDF-');
    await expect(
      page.getByText(`Se descargó el informe de ${nombre.toLowerCase()}.`),
    ).toBeVisible();
  });
});
