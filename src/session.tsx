import { Auth, type User } from '@/data';
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { clearTimer } from '@/focus';
import { storage } from '@/lib/storage';

export const auth = new Auth();

const USER_KEY = 'pos-user';

export type Session =
  | { status: 'loading' }
  | { status: 'signed-out'; email: string; unreachable?: boolean }
  | { status: 'ready'; user: User };

interface SessionActions {
  signIn(email: string, password: string): Promise<void>;
  signUp(account: { email: string; name: string; password: string }): Promise<void>;
  /** Asks for the password again but keeps everything on this device. */
  requireSignIn(): void;
  /** Call after the local data has been removed. */
  forget(): void;
  retry(): void;
}

const SessionContext = createContext<(SessionActions & { session: Session }) | null>(null);

export function useSession() {
  const value = useContext(SessionContext);
  if (!value) throw new Error('useSession needs SessionProvider');
  return value;
}

function rememberedUser(): User | null {
  try {
    return JSON.parse(storage.get(USER_KEY) ?? 'null');
  } catch {
    return null;
  }
}

/** Loads the app again, so nothing one account had open is left for the next one. */
const startOver = () => window.location.replace('/');

function initialSession(): Session {
  // A device that has signed in before opens at once, also offline. Syncing finds out
  // whether the sign-in is still valid.
  const user = rememberedUser();
  return user ? { status: 'ready', user } : { status: 'loading' };
}

export function SessionProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState(initialSession);

  useEffect(() => {
    if (session.status !== 'loading') return;
    let current = true;
    void auth.check().then((result) => {
      if (!current) return;
      if (result.status === 'signed-in') {
        storage.set(USER_KEY, JSON.stringify(result.user));
        setSession({ status: 'ready', user: result.user });
      } else {
        setSession({ status: 'signed-out', email: '', unreachable: result.status === 'unreachable' });
      }
    });
    return () => {
      current = false;
    };
  }, [session.status]);

  // Another tab signed out, or in to another account. The cookie is shared, so this tab has to follow.
  const userId = session.status === 'ready' ? session.user.id : null;
  useEffect(() => {
    const follow = (event: StorageEvent) => {
      if ((event.key === USER_KEY || event.key === null) && userId && rememberedUser()?.id !== userId) startOver();
    };
    window.addEventListener('storage', follow);
    return () => window.removeEventListener('storage', follow);
  }, [userId]);

  const enter = useCallback((user: User) => {
    const before = rememberedUser();
    storage.set(USER_KEY, JSON.stringify(user));
    if (before && before.id !== user.id) {
      clearTimer();
      return startOver();
    }
    setSession({ status: 'ready', user });
  }, []);

  const value = useMemo(
    () => ({
      session,
      signIn: async (email: string, password: string) => enter(await auth.signIn(email, password)),
      signUp: async (account: { email: string; name: string; password: string }) => enter(await auth.signUp(account)),
      requireSignIn: () => setSession({ status: 'signed-out', email: rememberedUser()?.email ?? '' }),
      forget: () => {
        storage.remove(USER_KEY);
        clearTimer();
        startOver();
      },
      retry: () => setSession({ status: 'loading' }),
    }),
    [session, enter],
  );
  return <SessionContext value={value}>{children}</SessionContext>;
}
