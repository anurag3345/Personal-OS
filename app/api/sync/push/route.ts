import { z } from 'zod';
import { asOwner, readBody, route } from '@server/api';

const schema = z.object({ owner: z.uuid(), mutations: z.array(z.record(z.string(), z.unknown())).max(1000), epoch: z.uuid().nullable() });

export const POST = route(async (request) => {
  const { owner, mutations, epoch } = await readBody(request, schema);
  const [row] = await asOwner(request, 'select public.sync_push($1, $2::jsonb, $3) as result', [owner, JSON.stringify(mutations), epoch]);
  return row!.result;
});
