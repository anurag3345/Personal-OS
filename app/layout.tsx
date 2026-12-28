import type { Metadata, Viewport } from 'next';
import { headers } from 'next/headers';
import type { ReactNode } from 'react';
import './globals.css';

export const metadata: Metadata = {
  title: 'Personal OS',
  description: 'Your private place for everyday life.',
  robots: { index: false },
  // Browsers keep icons for a long time. Raise the number when the logo changes.
  icons: {
    icon: [{ url: '/icon.svg?v=2', type: 'image/svg+xml' }, { url: '/icon-192.png?v=2', type: 'image/png', sizes: '192x192' }],
    apple: '/icon-192.png?v=2',
  },
};
export const viewport: Viewport = { width: 'device-width', initialScale: 1, viewportFit: 'cover', themeColor: '#1a1714' };

export default async function RootLayout({ children }: { children: ReactNode }) {
  const nonce = (await headers()).get('x-nonce') ?? undefined;
  return (
    // theme.js sets the colors before React starts, so the two never match here.
    <html lang="en" suppressHydrationWarning>
      <head><script src="/theme.js" nonce={nonce} suppressHydrationWarning /></head>
      {/* Browser extensions may add their own attributes here. */}
      <body suppressHydrationWarning>{children}</body>
    </html>
  );
}
