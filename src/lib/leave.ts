/** A full page load, so nothing private stays in the browser's memory after signing out. */
export function leaveTo(path: "/" | "/login") {
  window.location.href = path;
}
