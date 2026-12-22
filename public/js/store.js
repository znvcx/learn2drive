// Ce que l'appareil garde : la dernière version du suivi (lecture sans réseau), le brouillon de la sortie
// en cours et les sorties qui attendent le réseau. Tout est effacé à la déconnexion.
const P = 'l2d:';
export const store = {
  get(key) {
    try {
      return JSON.parse(localStorage.getItem(P + key));
    } catch {
      return null;
    }
  },
  set(key, value) {
    try {
      if (value == null) localStorage.removeItem(P + key);
      else localStorage.setItem(P + key, JSON.stringify(value));
      return true;
    } catch {
      return false; // stockage plein ou refusé
    }
  },
  clear() {
    try {
      Object.keys(localStorage).filter((k) => k.startsWith(P)).forEach((k) => localStorage.removeItem(k));
    } catch {
      // Rien à effacer.
    }
  },
};
