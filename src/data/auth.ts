import { createAuthClient } from 'better-auth/client';

export interface User {
  id: string;
  email: string;
  name: string;
}

export interface SessionInfo {
  id: string;
  token: string;
  userAgent: string;
  createdAt: Date;
  current: boolean;
}

export type SessionCheck = { status: 'signed-in'; user: User } | { status: 'signed-out' } | { status: 'unreachable' };

/** Sign-in, through Better Auth at /api/auth. The session is a cookie that scripts cannot read. */
export class Auth {
  readonly #client = createAuthClient();

  /** Whether new accounts are allowed here, and whether this would be the first one. */
  async entry(): Promise<{ signUpOpen: boolean; firstStart: boolean }> {
    const response = await fetch('/api/setup', { signal: AbortSignal.timeout(5000) }).catch(() => null);
    return response?.ok ? response.json() : { signUpOpen: false, firstStart: false };
  }

  /** Makes an account and signs in to it. */
  async signUp(account: { email: string; name: string; password: string }): Promise<User> {
    const data = await unwrap(this.#client.signUp.email(account));
    return toUser(data.user);
  }

  async check(): Promise<SessionCheck> {
    try {
      const { data, error } = await this.#client.getSession();
      if (data?.user) return { status: 'signed-in', user: toUser(data.user) };
      if (!error || error.status === 401) return { status: 'signed-out' };
      return { status: 'unreachable' };
    } catch (error) {
      return statusOf(error) === 401 ? { status: 'signed-out' } : { status: 'unreachable' };
    }
  }

  async signIn(email: string, password: string): Promise<User> {
    const data = await unwrap(this.#client.signIn.email({ email, password }));
    return toUser(data.user);
  }

  async signOut(): Promise<void> {
    await unwrap(this.#client.signOut());
  }

  async changePassword(currentPassword: string, newPassword: string): Promise<void> {
    await unwrap(this.#client.changePassword({ currentPassword, newPassword, revokeOtherSessions: true }));
  }

  async listSessions(): Promise<SessionInfo[]> {
    const [sessions, current] = await Promise.all([
      unwrap(this.#client.listSessions()),
      unwrap(this.#client.getSession()),
    ]);
    return sessions
      .map((session) => ({
        id: session.id,
        token: session.token,
        userAgent: session.userAgent ?? '',
        createdAt: new Date(session.createdAt),
        current: session.id === current?.session.id,
      }))
      .sort((a, b) => Number(b.current) - Number(a.current) || b.createdAt.getTime() - a.createdAt.getTime());
  }

  async revokeSession(token: string): Promise<void> {
    await unwrap(this.#client.revokeSession({ token }));
  }
}

function toUser(user: { id: string; email: string; name: string }): User {
  return { id: user.id, email: user.email, name: user.name };
}

function statusOf(error: unknown): number | undefined {
  return (error as { status?: number } | null)?.status;
}

/** Better Auth reports failures either by throwing or in an error field. Always throw. */
async function unwrap<T>(request: Promise<{ data: T; error: { message?: string; status?: number } | null }>): Promise<NonNullable<T>> {
  let failure: unknown;
  try {
    const { data, error } = await request;
    if (!error) return data as NonNullable<T>;
    failure = error;
  } catch (error) {
    failure = error;
  }
  const status = statusOf(failure);
  if (status === undefined || status === 0) throw new Error('Could not reach the sign-in service. Check your connection.');
  if (status === 429) throw new Error('Too many attempts. Wait a minute, then try again.');
  throw new Error((failure as Error).message || 'The sign-in service refused the request.');
}
