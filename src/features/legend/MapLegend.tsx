import { useId } from "react";
import { ChevronDown, List } from "lucide-react";
import { useI18n } from "@/context/i18n/context";
import type { LegendGroup } from "./legend";
import "@/styles/legend.css";

/** The key to a map's colours and marks, beside the map, with a button to hide it. */
export default function MapLegend({
  groups,
  open,
  onOpen,
  className = "",
}: {
  groups: LegendGroup[];
  open: boolean;
  onOpen: (open: boolean) => void;
  className?: string;
}) {
  const { t } = useI18n();
  const id = useId();
  if (!groups.length) return null;
  return (
    <aside className={`map-legend ${className}`} data-open={open} aria-label={t("legend.title")}>
      <button
        type="button"
        className="map-legend__toggle"
        aria-expanded={open}
        aria-controls={id}
        onClick={() => onOpen(!open)}
      >
        <List size={16} aria-hidden="true" />
        <span>{t(open ? "legend.hide" : "legend.show")}</span>
        <ChevronDown size={16} aria-hidden="true" className="map-legend__arrow" />
      </button>
      <div id={id} className="map-legend__body" hidden={!open}>
        {groups.map((group) => (
          <section key={group.id} data-legend={group.id}>
            <h3>{group.title}</h3>
            <ul>
              {group.items.map((item, k) =>
                item.kind === "ramp" ? (
                  <li key={k} className="map-legend__ramp">
                    <i
                      style={{ background: `linear-gradient(90deg, ${item.colors.join(", ")})` }}
                    />
                    <span>{item.from}</span>
                    <span>{item.to}</span>
                    {item.label && <small>{item.label}</small>}
                  </li>
                ) : (
                  <li key={k}>
                    {item.kind === "symbol" ? (
                      <b aria-hidden="true" style={{ color: item.color }}>
                        {item.symbol}
                      </b>
                    ) : (
                      <i
                        data-kind={item.kind}
                        style={{ "--mark": item.color } as React.CSSProperties}
                      />
                    )}
                    <span>{item.label}</span>
                    {"count" in item && item.count && <em>{item.count}</em>}
                  </li>
                ),
              )}
            </ul>
            {group.note && <p>{group.note}</p>}
          </section>
        ))}
      </div>
    </aside>
  );
}
