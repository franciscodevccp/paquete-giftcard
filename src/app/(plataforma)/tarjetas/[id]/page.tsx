import { redirect } from 'next/navigation';

/**
 * Ficha de la tarjeta (C.8, C.9). Hasta que T2.4 agregue la pestaña «Resumen», abre en el historial
 * de movimientos, que comprueba el permiso y el alcance.
 */
export default async function FichaDeTarjeta({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  redirect(`/tarjetas/${encodeURIComponent(id)}/movimientos`);
}
