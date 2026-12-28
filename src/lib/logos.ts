import type { Preferences } from '@/shared';

type LogoName = Preferences['logo'];

export const logoNames: Record<LogoName, string> = { path: 'P and sun', cup: 'Morning cup', home: 'Mountain home', danphe: 'Danphe' };

/** Each logo on a 64 by 64 square. The colours come from the theme: see --logo-main in app/globals.css. */
export const logoShapes: Record<LogoName, string> = {
  path:
    '<rect width="64" height="64" rx="21" style="fill:var(--logo-main)"/><path d="M20 47V29.5a12 12 0 1 1 12 12" fill="none" style="stroke:var(--logo-ink)" stroke-width="8" stroke-linecap="round"/><circle cx="32" cy="29.5" r="5" style="fill:var(--logo-light)"/>',
  cup:
    '<rect width="64" height="64" rx="21" style="fill:var(--logo-main)"/><path d="M45 36.500h2.500a5 5 0 0 1 0 10H42" fill="none" style="stroke:var(--logo-ink)" stroke-width="4.500" stroke-linecap="round"/><path d="M12 33.500h34V37a17 16 0 0 1-34 0Z" stroke-width="2" stroke-linejoin="round" style="fill:var(--logo-ink);stroke:var(--logo-ink)"/><path d="M18.500 28.500a10.500 10.500 0 0 1 21 0Z" style="fill:var(--logo-light)"/><path d="M29 11.500v-.01M17.200 16.300v-.01M40.800 16.300v-.01" style="stroke:var(--logo-light)" stroke-width="5" stroke-linecap="round"/>',
  home:
    '<rect width="64" height="64" rx="21" style="fill:var(--logo-light)"/><path d="M15 34 27.500 16l6.500 8.500 4.500-5.500L49 34v13.500H15Z" stroke-width="6" stroke-linejoin="round" style="fill:var(--logo-ink);stroke:var(--logo-ink)"/><path d="M25 50.500V41a7 7 0 0 1 14 0v9.500Z" style="fill:var(--logo-main)"/>',
  danphe:
    '<rect width="64" height="64" rx="21" style="fill:var(--logo-cool)"/><path d="M34 14.500 31.500 9M39.500 14l.8-6M44.500 16l4-4.800" style="stroke:var(--logo-ink)" stroke-width="3" stroke-linecap="round"/><path d="M50 22.500 57 27l-7 3.500Z" stroke-width="2" stroke-linejoin="round" style="fill:var(--logo-main);stroke:var(--logo-main)"/><path d="M9 33c5 1.500 10 .5 14-3 3-2.700 4-6 5.500-9a12.200 12.200 0 0 1 23 5.500C51.500 42 44 53 30 53 18 53 10 45 9 33Z" style="fill:var(--logo-ink)"/><path d="M19 39.500c6 1.500 13 0 17.500-6 1.500 8-3.500 13.500-9.500 13.500-4 0-7-3-8-7.500Z" style="fill:var(--logo-main)"/><circle cx="42" cy="25" r="2.800" style="fill:var(--logo-light)"/>',
};

/** A logo as an image address, for places that cannot read the colours of the page, such as the browser tab. */
export function logoImage(logo: LogoName, colors: CSSStyleDeclaration): string {
  const shapes = (logoShapes[logo] ?? logoShapes.path).replace(/var\((--[\w-]+)\)/g, (_, name: string) => colors.getPropertyValue(name).trim());
  return `data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64">${shapes}</svg>`)}`;
}
