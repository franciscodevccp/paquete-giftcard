'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { toast } from 'sonner';

import { Button } from '@/components/ui/button';
import {
  marcarNotificacionLeida,
  marcarTodasLasNotificacionesLeidas,
} from '@/server/acciones/alertas';

/**
 * Acciones de «Mis notificaciones» (T7.2, I.1): abrir una notificación la marca como leída y lleva a
 * su registro; también se marca una sola o todas, sin salir de la lista.
 */

/**
 * El título de la notificación, que lleva a su registro. Si no estaba leída, primero la marca como
 * leída.
 */
export function EnlaceDeNotificacion({
  id,
  url,
  leida,
  children,
}: {
  id: string;
  url: string;
  leida: boolean;
  children: string;
}) {
  const router = useRouter();
  return (
    <Link
      href={url}
      onClick={(evento) => {
        if (leida) return;
        evento.preventDefault();
        void marcarNotificacionLeida({ notificacionId: id }).then(() => router.push(url));
      }}
      className={leida ? 'hover:underline' : 'font-semibold hover:underline'}
    >
      {children}
    </Link>
  );
}

export function BotonMarcarLeida({ id }: { id: string }) {
  const router = useRouter();
  const [marcando, setMarcando] = useState(false);
  return (
    <Button
      variant="outline"
      size="sm"
      disabled={marcando}
      onClick={() =>
        void (async () => {
          setMarcando(true);
          const resultado = await marcarNotificacionLeida({ notificacionId: id });
          setMarcando(false);
          if (!resultado.ok) {
            toast.error(resultado.error.mensaje);
            return;
          }
          toast.success('La notificación quedó leída.');
          router.refresh();
        })()
      }
    >
      Marcar como leída
    </Button>
  );
}

export function BotonMarcarTodas() {
  const router = useRouter();
  const [marcando, setMarcando] = useState(false);
  return (
    <Button
      variant="outline"
      disabled={marcando}
      onClick={() =>
        void (async () => {
          setMarcando(true);
          const resultado = await marcarTodasLasNotificacionesLeidas();
          setMarcando(false);
          if (!resultado.ok) {
            toast.error(resultado.error.mensaje);
            return;
          }
          toast.success('Sus notificaciones quedaron leídas.');
          router.refresh();
        })()
      }
    >
      Marcar todas como leídas
    </Button>
  );
}
