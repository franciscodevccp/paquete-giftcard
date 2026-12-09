'use client';

import { Bell } from 'lucide-react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useEffect, useState, type MouseEvent } from 'react';
import { toast } from 'sonner';

import { Button } from '@/components/ui/button';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import {
  esquemaDelResumenDeLaCampana,
  type NotificacionDeLaCampana,
  type ResumenDeLaCampana,
} from '@/lib/alertas';
import { formatearFechaHora } from '@/lib/formato';
import {
  marcarNotificacionLeida,
  marcarTodasLasNotificacionesLeidas,
} from '@/server/acciones/alertas';

/**
 * Pide a `GET /api/notificaciones` lo que muestra la campana. Sin conexión o con una respuesta
 * inesperada, null: la campana conserva lo último que mostró.
 */
async function pedirResumen(senal?: AbortSignal): Promise<ResumenDeLaCampana | null> {
  try {
    const respuesta = await fetch('/api/notificaciones', { cache: 'no-store', signal: senal });
    if (!respuesta.ok) return null;
    const leido = esquemaDelResumenDeLaCampana.safeParse(await respuesta.json());
    return leido.success ? leido.data : null;
  } catch {
    return null;
  }
}

function textoDelContador(noLeidas: number): string {
  return noLeidas > 99 ? '99+' : String(noLeidas);
}

/**
 * Campana de notificaciones de la barra superior (T7.2, I.1; docs/06-modulos-y-pantallas.md, módulo
 * 8): el contador de las no leídas y las últimas notificaciones. Se actualiza al navegar y al abrirla.
 * Abrir una notificación la marca como leída y lleva a su registro.
 */
export function CampanaDeNotificaciones({ inicial }: { inicial: ResumenDeLaCampana }) {
  const router = useRouter();
  const ruta = usePathname();
  const [abierta, setAbierta] = useState(false);
  const [marcando, setMarcando] = useState(false);
  const [deLaPagina, setDeLaPagina] = useState(inicial);
  const [resumen, setResumen] = useState(inicial);
  // La página se volvió a dibujar en el servidor (por ejemplo, después de una acción): rige lo nuevo.
  if (inicial !== deLaPagina) {
    setDeLaPagina(inicial);
    setResumen(inicial);
  }

  // Al navegar, la estructura de la página no se vuelve a pedir al servidor: la campana se actualiza.
  useEffect(() => {
    const controlador = new AbortController();
    void pedirResumen(controlador.signal).then((leido) => {
      if (leido) setResumen(leido);
    });
    return () => controlador.abort();
  }, [ruta]);

  async function actualizar() {
    const leido = await pedirResumen();
    if (leido) setResumen(leido);
  }

  /**
   * Una notificación sin leer se marca como leída antes de ir a su registro: así la campana, que se
   * actualiza al navegar, ya no la cuenta.
   */
  async function abrir(
    evento: MouseEvent<HTMLAnchorElement>,
    notificacion: NotificacionDeLaCampana,
  ) {
    setAbierta(false);
    if (notificacion.leida) return;
    evento.preventDefault();
    setResumen((actual) => ({
      noLeidas: Math.max(0, actual.noLeidas - 1),
      ultimas: actual.ultimas.map((otra) =>
        otra.id === notificacion.id ? { ...otra, leida: true } : otra,
      ),
    }));
    await marcarNotificacionLeida({ notificacionId: notificacion.id });
    router.push(notificacion.url);
  }

  async function marcarTodas() {
    setMarcando(true);
    const resultado = await marcarTodasLasNotificacionesLeidas();
    setMarcando(false);
    if (!resultado.ok) {
      toast.error(resultado.error.mensaje);
      return;
    }
    toast.success('Sus notificaciones quedaron leídas.');
    await actualizar();
    router.refresh();
  }

  const { noLeidas, ultimas } = resumen;
  const etiqueta =
    noLeidas === 0 ? 'Notificaciones, ninguna sin leer' : `Notificaciones, ${noLeidas} sin leer`;

  return (
    <Popover
      open={abierta}
      onOpenChange={(abrirla) => {
        setAbierta(abrirla);
        if (abrirla) void actualizar();
      }}
    >
      <PopoverTrigger asChild>
        <Button variant="ghost" size="sm" aria-label={etiqueta} className="relative">
          <Bell aria-hidden="true" />
          {noLeidas > 0 && (
            <span
              aria-hidden="true"
              data-testid="contador-de-notificaciones"
              className="absolute -top-0.5 -right-0.5 min-w-5 rounded-full bg-destructive px-1 text-center text-xs leading-5 font-semibold text-white"
            >
              {textoDelContador(noLeidas)}
            </span>
          )}
        </Button>
      </PopoverTrigger>
      <PopoverContent align="end" className="w-[min(22rem,calc(100vw-2rem))] p-0">
        <div className="flex items-center justify-between gap-2 border-b px-4 py-2">
          <p className="text-sm font-semibold">Notificaciones</p>
          {noLeidas > 0 && (
            <Button
              variant="link"
              size="sm"
              className="h-auto min-h-11 px-0 md:min-h-9"
              disabled={marcando}
              onClick={() => void marcarTodas()}
            >
              Marcar todas como leídas
            </Button>
          )}
        </div>
        {ultimas.length === 0 ? (
          <p className="px-4 py-6 text-sm text-muted-foreground">
            No tiene notificaciones. Le avisaremos aquí cuando una alerta lo necesite.
          </p>
        ) : (
          <ul className="max-h-96 divide-y overflow-y-auto">
            {ultimas.map((notificacion) => (
              <li key={notificacion.id}>
                <Link
                  href={notificacion.url}
                  onClick={(evento) => void abrir(evento, notificacion)}
                  className="block px-4 py-3 hover:bg-muted focus-visible:bg-muted focus-visible:outline-none"
                >
                  <span className="flex items-start gap-2">
                    {!notificacion.leida && (
                      <span className="mt-1.5 size-2 shrink-0 rounded-full bg-primary">
                        <span className="sr-only">No leída: </span>
                      </span>
                    )}
                    <span className="min-w-0 [overflow-wrap:anywhere]">
                      <span
                        className={
                          notificacion.leida ? 'block text-sm' : 'block text-sm font-semibold'
                        }
                      >
                        {notificacion.titulo}
                      </span>
                      <span className="line-clamp-2 text-xs text-muted-foreground">
                        {notificacion.cuerpo}
                      </span>
                      <span className="text-xs text-muted-foreground">
                        {formatearFechaHora(new Date(notificacion.creadaEn))}
                      </span>
                    </span>
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        )}
        <div className="border-t px-4 py-2">
          <Link
            href="/notificaciones"
            onClick={() => setAbierta(false)}
            className="inline-flex min-h-11 items-center text-sm font-medium underline-offset-4 hover:underline md:min-h-9"
          >
            Ver todas las notificaciones
          </Link>
        </div>
      </PopoverContent>
    </Popover>
  );
}
