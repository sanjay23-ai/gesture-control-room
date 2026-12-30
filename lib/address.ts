/** One plain address. Rejects lists, display names and anything that could add a header. */
export const isAddress = (s: string) =>
  s.length <= 254 && /^[^\s@<>,;:"()[\]\\]+@[^\s@<>,;:"()[\]\\]+\.[a-z]{2,}$/i.test(s);
