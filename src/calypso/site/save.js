// Saving a float: the server makes the file (ask/floatFiles.server.ts) from
// Argo's newest data, and the browser puts it in the downloads.

// Hands a file to the browser.
export function keep(blob, name) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = name;
  const url = a.href;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 30_000);
}

// The choice of years for a float: all its dives, or one year of them.
export function fillYears(select, f) {
  const first = Number((f.launched ?? f.trajectory[0]?.time ?? f.time).slice(0, 4));
  const last = Number(f.time.slice(0, 4));
  select.replaceChildren(new Option('All dives since deployment', ''));
  for (let y = last; y >= first; y--) select.add(new Option(`Only ${y}`, y));
}

// A small spinner while something is being worked on (calypso.css, .is-busy).
export const busy = (el) => el.classList.add('is-busy');
export const calm = (el) => el.classList.remove('is-busy');

// `say` gets a line about how it's going.
export async function saveFloat(f, type, year, say) {
  say(type === 'pdf' ? 'Making the report. This takes a few seconds.' : 'Getting the numbers.');
  const slow = setTimeout(() => say('Still working. Argo is slow right now, or this float has many dives.'), 10_000);
  const name = `argo-${f.wmo}${year ? `-${year}` : ''}.${type}`;
  // Two minutes at most, and only a file that arrived whole is saved.
  const res = await fetch(`/files/${name}?dac=${f.dac}`, { signal: AbortSignal.timeout(120_000) }).catch(() => null);
  const file = res?.ok ? await res.blob().catch(() => null) : null;
  clearTimeout(slow);
  if (file?.size && file.size === Number(res.headers.get('x-file-size') ?? file.size)) {
    keep(file, `calypso-${name}`);
    say(`Done. Look for calypso-${name} in your downloads.`);
  } else {
    say({
      404: `This float has no good dives${year ? ` in ${year}` : ''}.`,
      429: 'That’s a lot of downloads at once. Wait a minute and try again.',
    }[res?.status] ?? 'Couldn’t get the data from Argo. Try again in a moment.');
  }
}
