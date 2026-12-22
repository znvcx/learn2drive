// Chargé avant l'affichage, pour éviter un éclair de l'autre thème. Sans choix : celui de l'appareil.
(() => {
  const dark = matchMedia('(prefers-color-scheme: dark)');
  const read = () => {
    try {
      return localStorage.getItem('l2d-theme') || 'auto';
    } catch {
      return 'auto';
    }
  };
  const apply = (t = read()) => {
    const on = t === 'dark' || (t === 'auto' && dark.matches);
    document.documentElement.dataset.theme = on ? 'dark' : 'light';
    document.querySelector('meta[name=theme-color]').content = on ? '#161a1f' : '#eceff2';
  };
  apply();
  dark.addEventListener('change', () => apply());
  window.l2dTheme = {
    get: read,
    set(t) {
      try {
        localStorage.setItem('l2d-theme', t);
      } catch {
        // Stockage refusé : le choix vaudra pour cette visite.
      }
      apply(t);
    },
  };
})();
