import { Client } from './client';

/** Every address opens the same app. src/app.tsx decides which screen to show. */
export default function Page() {
  return <Client />;
}
