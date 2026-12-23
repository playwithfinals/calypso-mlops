// The daily data job (.github/workflows/refresh-data.yml) commits fresh
// data to the repo every morning. The page reads it straight from GitHub,
// so it's live within minutes without republishing the site. If GitHub
// doesn't answer in time, the copy built into the site is used.
const REPO = 'https://raw.githubusercontent.com/playwithfinals/calypsofall2026/lovable-sync/';

// While working on the site (`vite dev`) it's always the copy in this folder.
export async function fetchDataFile(path, { fallback = null, ms = 6000 } = {}) {
  for (const url of [!import.meta.env.DEV && REPO + path, fallback].filter(Boolean)) {
    try {
      const res = await fetch(url, { signal: AbortSignal.timeout(ms) });
      if (res.ok) return await res.json();
    } catch {
      // try the next copy
    }
  }
  return null;
}

