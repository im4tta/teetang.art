import {
  Droplets,
  Flag,
  Mountain,
  MountainSnow,
  Play,
  TriangleAlert,
  type LucideIcon,
} from "lucide-react";
import type { TrailPointKind } from "./trail";

/** Colour and symbol of each kind of point, on the plate and in the list. */
export const POINT_STYLE: Record<TrailPointKind, { color: string; icon: LucideIcon }> = {
  start: { color: "#2f9e44", icon: Play },
  finish: { color: "#c92a2a", icon: Flag },
  summit: { color: "#7048e8", icon: Mountain },
  steep: { color: "#e03131", icon: TriangleAlert },
  ridge: { color: "#f08c00", icon: MountainSnow },
  water: { color: "#1971c2", icon: Droplets },
};
