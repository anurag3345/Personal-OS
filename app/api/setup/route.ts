import { route } from '@server/api';
import { canSignUp, hasAccounts } from '@server/auth';

/** What the entry screens offer: whether new accounts are allowed here, and whether this is the first one. */
export const GET = route(async (request) => {
  const signUpOpen = await canSignUp(request);
  return { signUpOpen, firstStart: signUpOpen && !(await hasAccounts()) };
});
