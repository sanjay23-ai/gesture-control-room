/** True only for requests from our own page, opened on this same computer. */
export function isOurPage(request: Request): boolean {
  const host = request.headers.get("host") ?? "";
  return (
    /^(localhost|127\.0\.0\.1)(:\d+)?$/.test(host) && // blocks DNS rebinding
    request.headers.get("origin") === `http://${host}` && // blocks other websites
    (request.headers.get("content-type") ?? "").startsWith("application/json")
  );
}

/** True for our own page on the public website too. Only for things that are safe to share with strangers. */
export function isOurSite(request: Request): boolean {
  const host = request.headers.get("host");
  return (
    isOurPage(request) ||
    (!!host &&
      request.headers.get("origin") === `https://${host}` &&
      (request.headers.get("content-type") ?? "").startsWith("application/json"))
  );
}
