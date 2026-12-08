// Update checks run only when you ask. They read GitHub's public release list and nothing else.
export const RELEASE_API = 'https://api.github.com/repos/BDesBrisay/posture-bot/releases/latest';
export const RELEASE_PAGE = 'https://github.com/BDesBrisay/posture-bot/releases/latest';

function parts(version) {
  return String(version).replace(/^v/, '').split('.').map(part => Number.parseInt(part, 10) || 0);
}

export function isNewer(candidate, current) {
  const a = parts(candidate);
  const b = parts(current);
  for (let i = 0; i < Math.max(a.length, b.length); i++) {
    if ((a[i] ?? 0) !== (b[i] ?? 0)) return (a[i] ?? 0) > (b[i] ?? 0);
  }
  return false;
}

/** Returns the latest release when it is newer than `current`, or null when you are up to date. */
export async function checkForUpdate(current, asset, fetcher = fetch) {
  const response = await fetcher(RELEASE_API, { headers: { Accept: 'application/vnd.github+json' } });
  if (!response.ok) throw Error('GitHub answered with HTTP ' + response.status + '.');
  const release = await response.json();
  const version = String(release.tag_name ?? '').replace(/^v/, '');
  if (!version || !isNewer(version, current)) return null;
  const file = release.assets?.find(item => item.name === asset);
  return { version, page: release.html_url || RELEASE_PAGE, download: file?.browser_download_url ?? null };
}
