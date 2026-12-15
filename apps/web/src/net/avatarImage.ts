const inFlight = new Map<string, Promise<Blob | string | null>>();

export function loadAvatar(src: string): Promise<Blob | string | null> {
  const pending = inFlight.get(src);
  if (pending !== undefined) return pending;

  // Browsers can display an image body even on a 404. Check the response first.
  // Some hosts allow embedding but disallow cross-origin fetches. For those,
  // let the browser load the URL directly and use the element's error event.
  const request = fetch(src, { credentials: "omit" })
    .then(
      (response) => (response.ok ? response.blob() : null),
      () => src,
    )
    .catch(() => null)
    .finally(() => inFlight.delete(src));
  inFlight.set(src, request);
  return request;
}
