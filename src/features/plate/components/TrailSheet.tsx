import type { ReactNode } from "react";
import { useI18n } from "@/context/i18n/context";
import PlateSheet from "./PlateSheet";

/** The hike's cards in a sheet, for phones. */
export default function TrailSheet({
  onClose,
  children,
}: {
  onClose: () => void;
  children: ReactNode;
}) {
  const { t } = useI18n();
  return (
    <PlateSheet title={t("plate.trail.title")} onClose={onClose}>
      {children}
    </PlateSheet>
  );
}
