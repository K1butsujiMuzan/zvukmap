export function isPublicHttps(uri: string): boolean {
  const url = URL.parse(uri);
  return Boolean(
    url?.protocol === 'https:' &&
    url.hostname &&
    !url.username &&
    !url.password,
  );
}

export function isPublicArtistLink(uri: string, kind: string): boolean {
  return (
    isPublicHttps(uri) ||
    (kind === 'CONTACT' && /^mailto:[^\s@/?#%]+@[^\s@/?#%]+$/iu.test(uri))
  );
}
