// Instellingen per apparaat, in localStorage. De sleutel verlaat het apparaat alleen richting api.github.com.

const SLEUTEL = 'recepten.instellingen';

const standaard = {
  token: '',
  eigenaar: 'loeffen',
  repo: 'recepten-data',
  tak: 'main',
  naam: '',
  verloopt: '',
  api: 'https://api.github.com',
};

export function instellingen() {
  try {
    return { ...standaard, ...JSON.parse(localStorage.getItem(SLEUTEL) || '{}') };
  } catch {
    return { ...standaard };
  }
}

export function bewaarInstellingen(wijziging) {
  const nieuw = { ...instellingen(), ...wijziging };
  localStorage.setItem(SLEUTEL, JSON.stringify(nieuw));
  return nieuw;
}

export function wisInstellingen() {
  localStorage.removeItem(SLEUTEL);
}

export const isIngesteld = () => !!instellingen().token;
