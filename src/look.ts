import { defaultPreferences, logos, type Preferences } from '@/shared';
import { logoImage } from '@/lib/logos';
import { storage } from '@/lib/storage';

const KEY = 'pos-look';

/** Applies light or dark, the colour theme and the logo, and remembers them so public/theme.js can use them at startup. */
export function applyLook({ theme, accent, logo }: Pick<Preferences, 'theme' | 'accent' | 'logo'>): () => void {
  const systemDark = matchMedia('(prefers-color-scheme: dark)');
  const apply = () => {
    const dark = theme === 'dark' || (theme === 'system' && systemDark.matches);
    document.documentElement.dataset.theme = dark ? 'dark' : 'light';
    document.documentElement.dataset.accent = accent;
    paintBrowser(logo);
  };
  apply();
  storage.set(KEY, JSON.stringify({ theme, accent, logo }));
  systemDark.addEventListener('change', apply);
  return () => systemDark.removeEventListener('change', apply);
}

/** The logo last used in this browser, for the screens before signing in. */
export function lastLogo(): Preferences['logo'] {
  try {
    const { logo } = JSON.parse(storage.get(KEY) ?? '{}');
    return logos.includes(logo) ? logo : defaultPreferences.logo;
  } catch {
    return defaultPreferences.logo;
  }
}

/** Gives the browser's own bar and tab the colours and logo of the app. */
export function paintBrowser(logo: Preferences['logo']): void {
  const colors = getComputedStyle(document.documentElement);
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', colors.getPropertyValue('--background').trim());
  for (const link of document.querySelectorAll<HTMLLinkElement>('link[rel="icon"]')) {
    link.type = 'image/svg+xml';
    link.href = logoImage(logo, colors);
  }
}
