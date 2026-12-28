// Applies the last used theme before the first paint. Kept in step with src/look.ts.
(function () {
  try {
    var look = JSON.parse(localStorage.getItem('pos-look') || '{}');
    var theme = look.theme || 'dark';
    var dark = theme === 'dark' || (theme === 'system' && matchMedia('(prefers-color-scheme: dark)').matches);
    document.documentElement.dataset.theme = dark ? 'dark' : 'light';
    if (look.accent) document.documentElement.dataset.accent = look.accent;
  } catch {}
})();
