import { useEffect, type RefObject } from "react";

/** Lets each block marked `data-in="no"` in once, when it first comes on screen. The styles decide how it arrives. */
export function useEntrance(root: RefObject<HTMLElement | null>) {
  useEffect(() => {
    const seen = new IntersectionObserver(
      (es) => {
        for (const e of es) {
          if (!e.isIntersecting) continue;
          (e.target as HTMLElement).dataset.in = "yes";
          seen.unobserve(e.target);
        }
      },
      { rootMargin: "0px 0px -14% 0px" },
    );
    root.current!.querySelectorAll('[data-in="no"]').forEach((el) => seen.observe(el));
    return () => seen.disconnect();
  }, [root]);
}
