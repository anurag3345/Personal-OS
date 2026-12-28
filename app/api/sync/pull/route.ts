import { z } from 'zod';
import { asOwner, readBody, route } from '@server/api';

const schema = z.object({ owner: z.uuid(), cursor: z.number().int().min(0), limit: z.number().int().min(1).max(1000) });

export const POST = route(async (request) => {
  const { owner, cursor, limit } = await readBody(request, schema);
  const [row] = await asOwner(request, 'select public.sync_pull($1, $2, $3) as result', [owner, cursor, limit]);
  return row!.result;
});
