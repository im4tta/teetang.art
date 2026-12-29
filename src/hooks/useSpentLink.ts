import { useEffect } from "react";

/**
 * Takes what a link carried out of the address, once the page stands. Not while it is being
 * made: React may begin a page twice, and the second time must still find the link.
 */
export function useSpentLink(path: string, spent: (search: string) => boolean = Boolean) {
  useEffect(() => {
    if (spent(window.location.search)) window.history.replaceState(window.history.state, "", path);
  }, [path, spent]);
}
