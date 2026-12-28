import { AwsClient } from 'aws4fetch';
import { requireEnv } from './lib.mjs';

/** A small client for one R2 bucket. */
export function openBucket() {
  const [accessKeyId, secretAccessKey, bucket] = requireEnv('R2_ACCESS_KEY_ID', 'R2_SECRET_ACCESS_KEY', 'R2_BUCKET');
  // R2_ENDPOINT is only needed for buckets with a jurisdiction, and for tests.
  const endpoint = process.env.R2_ENDPOINT || `https://${requireEnv('R2_ACCOUNT_ID')[0]}.r2.cloudflarestorage.com`;
  const client = new AwsClient({ accessKeyId, secretAccessKey, service: 's3', region: 'auto' });
  const base = `${endpoint}/${bucket}`;

  async function request(path, init) {
    const response = await client.fetch(`${base}${path}`, init);
    if (!response.ok) {
      const detail = (await response.text()).match(/<Message>(.*?)<\/Message>/)?.[1] ?? '';
      throw new Error(`R2 answered ${response.status} for ${init?.method ?? 'GET'} ${path}. ${detail}`);
    }
    return response;
  }
  return {
    put: (key, body) => request(`/${key}`, { method: 'PUT', body }),
    get: async (key) => new Uint8Array(await (await request(`/${key}`)).arrayBuffer()),
    size: async (key) => Number((await request(`/${key}`, { method: 'HEAD' })).headers.get('content-length')),
    /** Names sort by date, so the last one is the newest. */
    async list(prefix) {
      const keys = [];
      let token = '';
      do {
        const query = new URLSearchParams({ 'list-type': '2', prefix, ...(token && { 'continuation-token': token }) });
        const xml = await (await request(`?${query}`)).text();
        keys.push(...[...xml.matchAll(/<Key>(.*?)<\/Key>/g)].map((match) => match[1]));
        token = xml.match(/<NextContinuationToken>(.*?)<\/NextContinuationToken>/)?.[1] ?? '';
      } while (token);
      return keys.sort();
    },
  };
}
