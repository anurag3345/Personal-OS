import { appUrl, auth, canSignUp } from '@server/auth';

const handler = async (request: Request) => {
  // Browsers always send Origin with these, so another website cannot use your login.
  if (request.method !== 'GET' && request.headers.get('origin') !== new URL(appUrl).origin) return refuse('This request came from another website');
  if (new URL(request.url).pathname.includes('/sign-up') && !(await canSignUp(request))) return refuse('New accounts are closed here');
  return (await auth()).handler(request);
};
const refuse = (message: string) => Response.json({ message }, { status: 403 });
export { handler as GET, handler as POST };
