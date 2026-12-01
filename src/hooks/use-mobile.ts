import * as React from 'react';

const MOBILE_BREAKPOINT = 768;
const CONSULTA_MOVIL = `(max-width: ${MOBILE_BREAKPOINT - 1}px)`;

function suscribir(alCambiar: () => void) {
  const consulta = window.matchMedia(CONSULTA_MOVIL);
  consulta.addEventListener('change', alCambiar);
  return () => consulta.removeEventListener('change', alCambiar);
}

// Versión de shadcn reescrita con useSyncExternalStore: la original llamaba a setState dentro de un
// efecto, que la regla react-hooks/set-state-in-effect rechaza. En el servidor se asume escritorio.
export function useIsMobile() {
  return React.useSyncExternalStore(
    suscribir,
    () => window.matchMedia(CONSULTA_MOVIL).matches,
    () => false,
  );
}
