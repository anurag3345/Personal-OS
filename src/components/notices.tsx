import { Link } from 'react-router';
import { needsReview, useConflictHistory } from '@/conflicts';
import { plural } from '@/lib/utils';
import { useSession } from '@/session';
import { useSyncState } from '@/workspace';
import { Button } from './ui/button';

/** Messages that need attention, shown under the page header. */
export function Notices() {
  return (
    <>
      <SignInNotice />
      <ReviewNotice />
    </>
  );
}

function SignInNotice() {
  const { requireSignIn } = useSession();
  const { phase } = useSyncState();
  if (phase !== 'signed-out') return null;
  return (
    <div role="alert" className={notice}>
      <p>You were signed out. New work is kept on this device until you sign in.</p>
      <Button variant="link" size="inline" onClick={requireSignIn}>Sign in</Button>
    </div>
  );
}

/** Money edited on two devices waits here until the owner picks a value. */
function ReviewNotice() {
  const history = useConflictHistory();
  const waiting = history.data?.filter((entry) => needsReview(entry)).length ?? 0;
  if (!waiting) return null;
  return (
    <div role="alert" className={notice}>
      <p>{plural(waiting, 'money record')} edited in two places. Choose which one is right.</p>
      <Link to="/settings/sync" className="text-accent-ink underline underline-offset-4">Review</Link>
    </div>
  );
}

const notice = 'mb-5 flex flex-wrap items-center gap-x-4 gap-y-1 rounded-md border border-warning/40 bg-warning/8 px-4 py-2.5 text-sm';
