/** The search root a document was found under — its top-level directory
 *  (e.g. `specs/foo/bar.md` → `specs`). The configured roots live server-side;
 *  the first path segment is the client-visible label for AC-6. A path with no
 *  separator (a document at the clone root) has no root and returns "". */
export function searchRoot(path: string): string {
  const slash = path.indexOf("/");
  return slash === -1 ? "" : path.slice(0, slash);
}
