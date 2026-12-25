import { useI18n } from "@/context/i18n/context";
import { RIDES, type Ride } from "./shopLink";

/** What travels the way: each is a small 3D model in the preview. */
export default function RidePicker({
  value,
  onChange,
}: {
  value: Ride;
  onChange: (ride: Ride) => void;
}) {
  const { t } = useI18n();
  return (
    <div className="shop-choice" role="group" aria-label={t("shop.ride")}>
      {RIDES.map((ride) => (
        <button
          key={ride}
          type="button"
          aria-pressed={value === ride}
          onClick={() => onChange(ride)}
        >
          {t(`shop.ride.${ride}`)}
        </button>
      ))}
    </div>
  );
}
