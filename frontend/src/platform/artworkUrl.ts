const DZ_BLANK_RE = /dzcdn\.net\/images\/(?:artist|cover)\/\//i;
const DZ_SIZE_RE = /^(https:\/\/cdn-images\.dzcdn\.net\/images\/(?:artist|cover)\/[0-9a-f]+\/)(?:1000x1000|500x500)(-000000-80-0-0\.jpg)$/i;

export function cleanArtworkUrl(url?: string | null): string {
  const value = (url || '').trim();
  if (!value || DZ_BLANK_RE.test(value)) return '';
  return value;
}

export function thumbArtworkUrl(url?: string | null, size: 250 | 500 = 250): string {
  const clean = cleanArtworkUrl(url);
  if (!clean) return '';
  return clean.replace(DZ_SIZE_RE, `$1${size}x${size}$2`);
}
