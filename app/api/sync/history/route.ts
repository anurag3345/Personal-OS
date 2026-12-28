import { z } from 'zod';
import { asOwner, readBody, route } from '@server/api';

/** Values that lost when something was edited on two devices, newest first. */
export const GET = route((request) =>
  asOwner(request, `select id, entity, record_id, lost_values, kept_values, created_at, reviewed_at
    from public.record_history order by created_at desc limit 50`));

/** Marks one as settled by the owner. */
export const PATCH = route(async (request) => {
  const { id } = await readBody(request, z.object({ id: z.uuid() }));
  return asOwner(request, 'update public.record_history set reviewed_at = now() where id = $1 returning id', [id]);
});
