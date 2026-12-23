type Click = Pick<MouseEvent, "button" | "metaKey" | "ctrlKey" | "shiftKey" | "altKey" | "target">;

const NOT_A_PAGE = /^\/(api|auth)(\/|$)/;

export function linkFollowedInTab(click: Click): HTMLAnchorElement | null {
  if (click.button !== 0 || click.metaKey || click.ctrlKey || click.shiftKey || click.altKey) return null;
  const link = click.target instanceof Element ? click.target.closest<HTMLAnchorElement>("a[href]") : null;
  if (!link || link.origin !== window.location.origin || NOT_A_PAGE.test(link.pathname)) return null;
  if (link.hasAttribute("download") || (link.target !== "" && link.target !== "_self")) return null;
  return link;
}

let arrivingByLink = false;

export function noteLinkFollowed(): void {
  arrivingByLink = true;
}

export function takeArrivalByLink(): boolean {
  const arrived = arrivingByLink;
  arrivingByLink = false;
  return arrived;
}
