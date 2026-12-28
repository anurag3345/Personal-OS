import type { Preferences } from '@/shared';
import { logoShapes } from '@/lib/logos';

/** The chosen mark, in the colours of the theme around it. */
export function Logo({ logo, className }: { logo: Preferences['logo']; className?: string }) {
  // The shapes are fixed text from src/lib/logos.ts, never anything a person typed.
  return <svg viewBox="0 0 64 64" aria-hidden className={className} dangerouslySetInnerHTML={{ __html: logoShapes[logo] ?? logoShapes.path }} />;
}
