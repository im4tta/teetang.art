/** Shop directions: a 2D or 3D map from a landmark to a shop, to send or print. */
import { useEffect, useMemo, useRef, useState } from "react";
import { Link } from "react-router-dom";
import type { Map as MaplibreMap } from "maplibre-gl";
import { Download, LocateFixed, Navigation, Share2 } from "lucide-react";
import Toaster from "@/components/ui/Toaster";
import { AppProviders } from "@/context/AppProviders";
import { useI18n } from "@/context/i18n/context";
import { drawCard } from "@/features/shop/card";
import ShopMap, { TILT, type PinKind } from "@/features/shop/ShopMap";
import {
  directionsUrl,
  parseSpot,
  readShop,
  shopQuery,
  shopUrl,
  type Shop,
  type Spot,
} from "@/features/shop/shopLink";
import ShopTour from "@/features/shop/ShopTour";
import { fetchRoad, measure, type Road } from "@/features/shop/tour";
import { useLocationAutocomplete } from "@/hooks/useLocationAutocomplete";
import { triggerDownloadBlob } from "@/services/export/fileDownloader";
import { notify } from "@/services/notify";
import { shareOrCopy } from "@/services/share/shareSheet";
import "@/styles/plate.css";
import "@/styles/shop.css";

interface Way {
  key: string;
  points: [number, number][];
  /** Nothing when no road was found and the points are only a straight line. */
  road: Road | null;
}

const NO_WAY: Way["points"] = [];

const distanceText = (metres: number) =>
  metres < 1000 ? `${Math.round(metres / 10) * 10} m` : `${(metres / 1000).toFixed(1)} km`;

/** A search box that also takes coordinates and Google Maps links. */
function PlaceSearch({ label, onFound }: { label: string; onFound: (spot: Spot) => void }) {
  const { t } = useI18n();
  const [text, setText] = useState("");
  const [focused, setFocused] = useState(false);
  const typed = parseSpot(text);
  const isLink = /^https?:/i.test(text.trim());
  const { locationSuggestions, isLocationSearching } = useLocationAutocomplete(
    text,
    focused && !typed && !isLink,
  );
  const choose = (spot: Spot) => {
    onFound(spot);
    setText("");
  };

  return (
    <div className="shop-search">
      <input
        type="search"
        aria-label={label}
        placeholder={t("shop.search")}
        value={text}
        onChange={(event) => {
          const spot = parseSpot(event.target.value);
          if (spot && /^https?:/i.test(event.target.value.trim())) choose(spot);
          else setText(event.target.value);
        }}
        onKeyDown={(event) => event.key === "Enter" && typed && choose(typed)}
        onFocus={() => setFocused(true)}
        onBlur={() => setFocused(false)}
      />
      {isLink && <p className="shop-hint">{t("shop.shortLink")}</p>}
      {(typed || isLocationSearching || locationSuggestions.length > 0) && (
        // Kept open while an answer is pressed.
        <ul className="shop-results" onMouseDown={(event) => event.preventDefault()}>
          {typed && (
            <li>
              <button type="button" onClick={() => choose(typed)}>
                {t("shop.usePoint")} {typed.lat}, {typed.lon}
              </button>
            </li>
          )}
          {isLocationSearching && <li className="shop-hint">{t("location.searching")}</li>}
          {locationSuggestions.map((found) => (
            <li key={`${found.lat},${found.lon}`}>
              <button
                type="button"
                onClick={() => choose({ lat: Number(found.lat), lon: Number(found.lon) })}
              >
                {found.label}
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function ShopDirections() {
  const { t, lang, toggleLang } = useI18n();
  const [shop, setShop] = useState<Shop>(() => readShop(window.location.search));
  const [picking, setPicking] = useState<PinKind>(() => (shop.shop ? "from" : "shop"));
  const [found, setFound] = useState<Way | null>(null);
  const mapRef = useRef<MaplibreMap | null>(null);
  const [playing, setPlaying] = useState(false);
  const change = (changes: Partial<Shop>) => setShop((old) => ({ ...old, ...changes }));

  // The address bar always holds the map on screen.
  useEffect(() => {
    window.history.replaceState(window.history.state, "", `/shop${shopQuery(shop)}`);
  }, [shop]);

  useEffect(() => {
    document.title = `${t("shop.title")} · teetang.art`;
  }, [t]);

  const key = shop.shop && shop.from ? JSON.stringify([shop.from, shop.shop]) : "";
  useEffect(() => {
    if (!key) return;
    let cancelled = false;
    const [start, end] = JSON.parse(key) as [Spot, Spot];
    const ends: [[number, number], [number, number]] = [
      [start.lon, start.lat],
      [end.lon, end.lat],
    ];
    void fetchRoad(...ends).then((road) => {
      if (!cancelled) setFound({ key, points: road?.points ?? ends, road });
    });
    return () => {
      cancelled = true;
    };
  }, [key]);

  const way = found && found.key === key ? found : null;
  const distance = useMemo(() => (way ? distanceText(measure(way.points).pop()!) : ""), [way]);
  const title = shop.name.trim() || t("shop.defaultName");
  const fromLabel = shop.landmark.trim() || t("shop.defaultFrom");

  const place = (kind: PinKind, spot: Spot) =>
    change(kind === "shop" ? { shop: spot } : { from: spot });

  const pick = (spot: Spot) => {
    // A touch while the tour plays is not a new pin.
    if (playing) return;
    place(picking, spot);
    // After the shop comes the landmark.
    if (picking === "shop" && !shop.from) setPicking("from");
  };

  const locate = () => {
    const failed = () => notify(t("plate.locateFailed"), { tone: "error" });
    if (!navigator.geolocation) return failed();
    navigator.geolocation.getCurrentPosition(
      ({ coords }) => pick({ lat: coords.latitude, lon: coords.longitude }),
      failed,
      { timeout: 10_000, maximumAge: 60_000 },
    );
  };

  const share = async () => {
    const outcome = await shareOrCopy({ title, url: shopUrl(shop) });
    if (outcome === "copied") notify(t("shop.copied"));
    if (outcome === "failed") notify(t("shop.failed"), { tone: "error" });
  };

  const save = async () => {
    const map = mapRef.current;
    if (!map || !shop.shop) return;
    try {
      const blob = await drawCard({
        map,
        shop: shop.shop,
        from: shop.from,
        title,
        // A straight line is not how far the customer has to go.
        subtitle: way?.road ? `${t("shop.from")} ${fromLabel} · ${distance}` : "",
        fromLabel,
        phone: shop.phone.trim(),
        scan: t("shop.scan"),
      });
      await triggerDownloadBlob(blob, "shop-directions.png");
    } catch {
      notify(t("shop.failed"), { tone: "error" });
    }
  };

  return (
    <div className="plate-page shop-page">
      <header className="plate-header">
        <Link to="/" className="plate-brand" aria-label={t("plate.home")}>
          <img src="/assets/logo.svg" alt="" width={28} height={28} />
          <span>teetang.art</span>
        </Link>
        <h1 className="plate-header__title">{t("shop.title")}</h1>
        <button
          type="button"
          className="plate-icon-btn plate-lang"
          onClick={toggleLang}
          aria-label={lang === "en" ? "Switch to Khmer" : "ប្ដូរទៅអង់គ្លេស"}
        >
          {lang === "en" ? "KH" : "EN"}
        </button>
      </header>

      <main className="shop-main">
        <section className="shop-stage">
          <ShopMap
            mapRef={mapRef}
            shop={shop.shop}
            from={shop.from}
            shopLabel={title}
            fromLabel={fromLabel}
            way={way?.points ?? NO_WAY}
            straight={way ? !way.road : false}
            tilted={shop.tilted || playing}
            onPick={pick}
            onMove={place}
          />
          {way?.road && (
            <ShopTour
              mapRef={mapRef}
              road={way.road}
              shopName={title}
              pitch={shop.tilted ? TILT : 0}
              playing={playing}
              onPlaying={setPlaying}
            />
          )}
          {!playing && (
            <div className="shop-views" role="group" aria-label={t("shop.view")}>
              {[false, true].map((tilted) => (
                <button
                  key={String(tilted)}
                  type="button"
                  aria-pressed={shop.tilted === tilted}
                  onClick={() => change({ tilted })}
                >
                  {tilted ? "3D" : "2D"}
                </button>
              ))}
            </div>
          )}
        </section>

        <section className="shop-panel">
          {shop.shop && (
            <a
              className="shop-button shop-button--main"
              href={directionsUrl(shop.shop)}
              target="_blank"
              rel="noreferrer"
            >
              <Navigation size={20} /> {t("shop.go")}
            </a>
          )}
          <p className="shop-status" role="status">
            {way &&
              (!way.road
                ? t("shop.noRoad")
                : `${t("shop.from")} ${fromLabel} · ${distance} ${t("shop.byRoad")}`)}
          </p>

          <div className="shop-tabs" role="group" aria-label={t("shop.pins")}>
            {(["shop", "from"] as const).map((kind) => (
              <button
                key={kind}
                type="button"
                data-kind={kind}
                aria-pressed={picking === kind}
                onClick={() => setPicking(kind)}
              >
                {t(kind === "shop" ? "shop.pinShop" : "shop.pinFrom")}
                {shop[kind] && " ✓"}
              </button>
            ))}
          </div>
          <p className="shop-hint">{t(picking === "shop" ? "shop.tapShop" : "shop.tapFrom")}</p>
          <div className="shop-row">
            <PlaceSearch label={t("shop.search")} onFound={pick} />
            <button
              type="button"
              className="plate-icon-btn"
              onClick={locate}
              aria-label={t("plate.locate")}
            >
              <LocateFixed size={20} />
            </button>
          </div>

          {(["name", "landmark", "phone"] as const).map((field) => (
            <label key={field} className="shop-field">
              <span>{t(`shop.${field}`)}</span>
              <input
                type={field === "phone" ? "tel" : "text"}
                maxLength={field === "phone" ? 40 : 60}
                value={shop[field]}
                onChange={(event) => change({ [field]: event.target.value })}
              />
            </label>
          ))}

          <div className="shop-row">
            <button type="button" className="shop-button" disabled={!shop.shop} onClick={share}>
              <Share2 size={20} /> {t("shop.share")}
            </button>
            <button
              type="button"
              className="shop-button"
              disabled={!shop.shop || playing}
              onClick={save}
            >
              <Download size={20} /> {t("shop.save")}
            </button>
          </div>
        </section>
      </main>
      <Toaster />
    </div>
  );
}

export default function ShopPage() {
  return (
    <AppProviders>
      <ShopDirections />
    </AppProviders>
  );
}
