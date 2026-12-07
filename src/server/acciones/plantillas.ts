import { definirAccion } from './cliente';
import { accionesDeTarjetas } from './definiciones/tarjetas';

/**
 * Plantillas de las cargas masivas (C.2). No es un módulo de acciones de servidor (`'use server'`):
 * la llama solo la ruta de src/app/api/plantillas/, que arma el archivo, como las exportaciones.
 */
export const descargarPlantillaDeTarjetas = definirAccion(
  accionesDeTarjetas.descargarPlantillaDeTarjetas,
);
