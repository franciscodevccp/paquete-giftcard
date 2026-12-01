/** Pie de página con el contacto de soporte (`CORREO_SOPORTE`). */
export function PieDePagina({ correoSoporte }: { correoSoporte: string }) {
  return (
    <footer className="border-t px-4 py-3 text-sm text-muted-foreground md:px-6">
      ¿Necesita ayuda? Escriba a soporte:{' '}
      <a
        href={`mailto:${correoSoporte}`}
        // En bloque: en pantallas angostas el correo baja completo a la línea siguiente.
        className="inline-block max-w-full font-medium break-all text-foreground underline underline-offset-4"
      >
        {correoSoporte}
      </a>
    </footer>
  );
}
