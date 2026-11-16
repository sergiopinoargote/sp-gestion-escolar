'use client';

import { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { api, refreshSession, setAccessToken } from './api';
import type { Me, Role } from './types';

type Status = 'loading' | 'signed-in' | 'signed-out';

interface SessionValue {
  status: Status;
  me: Me | null;
  signIn: (email: string, password: string) => Promise<void>;
  signOut: () => Promise<void>;
  reload: () => Promise<void>;
  has: (...roles: Role[]) => boolean;
}

const SessionContext = createContext<SessionValue | null>(null);

export function SessionProvider({ children }: { children: React.ReactNode }) {
  const [status, setStatus] = useState<Status>('loading');
  const [me, setMe] = useState<Me | null>(null);

  const loadMe = useCallback(async () => {
    setMe(await api<Me>('GET', '/auth/me'));
    setStatus('signed-in');
  }, []);

  // Al abrir la app se intenta recuperar la sesión con la cookie.
  useEffect(() => {
    let cancelled = false;
    refreshSession()
      .then(async (ok) => {
        if (cancelled) return;
        if (ok) await loadMe();
        else setStatus('signed-out');
      })
      .catch(() => !cancelled && setStatus('signed-out'));
    return () => {
      cancelled = true;
    };
  }, [loadMe]);

  const signIn = useCallback(
    async (email: string, password: string) => {
      const session = await api<{ accessToken: string }>('POST', '/auth/login', { email, password });
      setAccessToken(session.accessToken);
      await loadMe();
    },
    [loadMe],
  );

  const signOut = useCallback(async () => {
    await api('POST', '/auth/logout').catch(() => undefined);
    setAccessToken(null);
    setMe(null);
    setStatus('signed-out');
  }, []);

  // El idioma del documento sigue al de la institución activa.
  useEffect(() => {
    if (me) document.documentElement.lang = me.user.institution.locale.startsWith('it') ? 'it' : 'es';
  }, [me]);

  const reload = useCallback(async () => {
    await loadMe();
  }, [loadMe]);

  const has = useCallback((...roles: Role[]) => roles.some((role) => me?.user.roles.includes(role)), [me]);

  return <SessionContext.Provider value={{ status, me, signIn, signOut, reload, has }}>{children}</SessionContext.Provider>;
}

export function useSession(): SessionValue {
  const value = useContext(SessionContext);
  if (!value) throw new Error('useSession debe usarse dentro de SessionProvider');
  return value;
}

/** Sesión garantizada: solo para pantallas bajo el layout autenticado. */
export function useMe(): Me {
  const { me } = useSession();
  if (!me) throw new Error('Pantalla autenticada sin sesión');
  return me;
}
