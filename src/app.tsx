import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { useEffect } from 'react';
import { createBrowserRouter, Navigate, RouterProvider } from 'react-router';
import { Toaster } from 'sonner';
import { Shell } from './components/shell';
import { CalendarPage } from './screens/calendar';
import { EntryPage } from './screens/entry';
import { FinancePage } from './screens/finance';
import { FocusPage } from './screens/focus';
import { GoalsPage } from './screens/goals';
import { HabitsPage } from './screens/habits';
import { InboxPage } from './screens/inbox';
import { JournalPage } from './screens/journal';
import { JournalEntryPage } from './screens/journal-entry';
import { MindSpacePage } from './screens/mind-space';
import { MyDayPage } from './screens/my-day';
import { NotePage } from './screens/note';
import { OverviewPage } from './screens/overview';
import { ProjectPage } from './screens/project';
import { ProjectsPage } from './screens/projects';
import { ReportsPage } from './screens/reports';
import { SettingsPage } from './screens/settings';
import { TasksPage } from './screens/tasks';
import { SessionProvider, useSession } from './session';
import { WorkspaceProvider } from './workspace';

const queryClient = new QueryClient();

// Screens change in the browser, without asking the server, so they also open offline.
const router = createBrowserRouter([
  {
    element: <Shell />,
    children: [
      { path: '/', element: <OverviewPage /> },
      { path: '/my-day', element: <MyDayPage /> },
      { path: '/habits', element: <HabitsPage /> },
      { path: '/inbox', element: <InboxPage /> },
      { path: '/calendar', element: <CalendarPage /> },
      { path: '/tasks', element: <TasksPage /> },
      { path: '/focus', element: <FocusPage /> },
      { path: '/projects', element: <ProjectsPage /> },
      { path: '/projects/:id', element: <ProjectPage /> },
      { path: '/goals', element: <GoalsPage /> },
      { path: '/mind-space', element: <MindSpacePage /> },
      { path: '/mind-space/:id', element: <NotePage /> },
      { path: '/journal', element: <JournalPage /> },
      { path: '/journal/:id', element: <JournalEntryPage /> },
      { path: '/reports', element: <ReportsPage /> },
      { path: '/finance', element: <Navigate to="/finance/home" replace /> },
      { path: '/finance/:view', element: <FinancePage /> },
      { path: '/settings', element: <Navigate to="/settings/account" replace /> },
      { path: '/settings/:section', element: <SettingsPage /> },
      { path: '*', element: <Navigate to="/" replace /> },
    ],
  },
]);

export default function App() {
  useEffect(() => {
    // Keeps the app itself on the device, so it opens without a connection.
    if (process.env.NODE_ENV === 'production') void navigator.serviceWorker?.register('/sw.js');
    else void dropOfflineCopy();
  }, []);
  return (
    <QueryClientProvider client={queryClient}>
      <SessionProvider><Gate /></SessionProvider>
      <Toaster
        position="bottom-right"
        mobileOffset={{ bottom: 96 }}
        toastOptions={{ style: { background: 'var(--popover)', color: 'var(--foreground)', borderColor: 'var(--border)', fontFamily: 'inherit' } }}
      />
    </QueryClientProvider>
  );
}

/** While changing code, a saved offline copy would keep showing the old version. */
async function dropOfflineCopy() {
  const controlled = Boolean(navigator.serviceWorker?.controller);
  const workers = (await navigator.serviceWorker?.getRegistrations()) ?? [];
  await Promise.all(workers.map((worker) => worker.unregister()));
  if (!controlled) return;
  await caches.delete('personal-os');
  window.location.reload();
}

function Gate() {
  const { session } = useSession();
  switch (session.status) {
    case 'loading': return <p className="sr-only" role="status">Loading</p>;
    case 'signed-out': return <EntryPage email={session.email} unreachable={session.unreachable} />;
    case 'ready':
      return (
        <WorkspaceProvider key={session.user.id} user={session.user}>
          <RouterProvider router={router} />
        </WorkspaceProvider>
      );
  }
}
