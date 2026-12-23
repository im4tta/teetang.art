import { useState } from "react";
import { readLegendOpen, writeLegendOpen } from "./legend";

/** Whether the legend shows; remembered for every map. */
export function useLegendOpen(fallback = true): [boolean, (open: boolean) => void] {
  const [open, setOpen] = useState(() => readLegendOpen(fallback));
  return [
    open,
    (next) => {
      setOpen(next);
      writeLegendOpen(next);
    },
  ];
}
