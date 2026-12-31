/** Minimal reactive History API router using Svelte 5 runes. */

function currentPath(): string {
  if (typeof window === "undefined") return "/";
  return window.location.pathname || "/";
}

export const router = $state({
  path: currentPath(),
});

export function navigate(to: string, replace = false): void {
  if (typeof window === "undefined") return;
  const target = to.startsWith("/") ? to : `/${to}`;
  if (window.location.pathname !== target) {
    if (replace) {
      window.history.replaceState({}, "", target);
    } else {
      window.history.pushState({}, "", target);
    }
  }
  router.path = target;
  window.scrollTo({ top: 0, behavior: "auto" });
}

export function initRouter(): () => void {
  if (typeof window === "undefined") return () => {};
  const onPop = () => {
    router.path = currentPath();
  };
  window.addEventListener("popstate", onPop);
  return () => window.removeEventListener("popstate", onPop);
}
