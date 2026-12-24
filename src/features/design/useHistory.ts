import { useCallback, useState } from "react";

interface Steps<T> {
  past: T[];
  now: T;
  future: T[];
  /** What the last change was part of. */
  part: string;
}

const MOST = 80;

/** A value that can be undone. Changes that share a `part`, like one drag, are one step. */
export function useHistory<T>(first: T) {
  const [steps, setSteps] = useState<Steps<T>>({ past: [], now: first, future: [], part: "" });

  const change = useCallback((make: (now: T) => T, part = "") => {
    setSteps((old) => {
      const now = make(old.now);
      if (now === old.now) return old;
      const same = part !== "" && part === old.part;
      return { past: same ? old.past : [...old.past, old.now].slice(-MOST), now, future: [], part };
    });
  }, []);
  const undo = useCallback(() => {
    setSteps(({ past, now, future, part }) =>
      past.length
        ? {
            past: past.slice(0, -1),
            now: past[past.length - 1]!,
            future: [now, ...future],
            part: "",
          }
        : { past, now, future, part },
    );
  }, []);
  const redo = useCallback(() => {
    setSteps(({ past, now, future, part }) =>
      future.length
        ? { past: [...past, now], now: future[0]!, future: future.slice(1), part: "" }
        : { past, now, future, part },
    );
  }, []);
  return {
    now: steps.now,
    change,
    undo,
    redo,
    canUndo: steps.past.length > 0,
    canRedo: steps.future.length > 0,
  };
}
