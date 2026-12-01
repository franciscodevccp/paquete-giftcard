import { notFound } from 'next/navigation';

/**
 * Toda ruta que no existe muestra «No encontramos lo que busca» dentro de la estructura de la
 * plataforma, con el menú a la vista. Las rutas que existen tienen prioridad sobre esta.
 */
export default function RutaInexistente(): never {
  notFound();
}
