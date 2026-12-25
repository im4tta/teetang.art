/** Shop directions: a 2D or 3D map from a landmark to a shop, to send or print. */
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Link } from "react-router-dom";
import type { Map as MaplibreMap } from "maplibre-gl";
import {
  Compass,
  Download,
  LocateFixed,
  MapPinned,
  Navigation,
  Share2,
  Undo2,
  Video,
} from "lucide-react";
import Toaster from "@/components/ui/Toaster";
import { AppProviders } from "@/context/AppProviders";
import { useI18n } from "@/context/i18n/context";
import { areaQuery } from "@/features/area/areaLink";
import { drawCard } from "@/features/shop/card";
import ShopMap, { TILT, type PinKind } from "@/features/shop/ShopMap";
import {
  directionsUrl,
  MOST_VIA,
  readShop,
  SHOP_ICONS,
  shopQuery,
  shopUrl,
  type Shop,
  type Spot,
} from "@/features/shop/shopLink";
import PlaceSearch from "@/features/shop/PlaceSearch";
import RidePicker from "@/features/shop/RidePicker";
import ShopTour from "@/features/shop/ShopTour";
import { followPhone, type Fix, type Phone } from "@/features/shop/phone";
import {
  drawnRoad,
  fetchRoad,
  measure,
  nearestOn,
  type Point,
  type Road,
} from "@/features/shop/tour";
import { DRAWINGS } from "@/features/design/drawings";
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

/** Metres off the way, and seconds of it, before a new one is looked for. */
const ASTRAY = 60;
const PATIENCE = 8;
/** Seconds between two such searches, to go easy on the free road service. */
const AGAIN = 20;
/** A first spot better than this is taken at once; after some seconds any is. */
const SURE = 60;
const WAIT = 6;

const NO_WAY: Way["points"] = [];
const NO_VIA: Spot[] = [];

const distanceText = (metres: number) =>
  metres < 1000 ? `${Math.round(metres / 10) * 10} m` : `${(metres / 1000).toFixed(1)} km`;

function ShopDirections() {
  const { t, lang, toggleLang } = useI18n();
  const [shop, setShop] = useState<Shop>(() => readShop(window.location.search));
  const [picking, setPicking] = useState<PinKind | "via">(() => (shop.shop ? "from" : "shop"));
  const [found, setFound] = useState<Way | null>(null);
  const mapRef = useRef<MaplibreMap | null>(null);
  const [playing, setPlaying] = useState(false);
  const [film, setFilm] = useState(false);
  const [filming, setFilming] = useState(false);
  /** While the phone leads, the way starts where it was last found. */
  const [here, setHere] = useState<Spot | null>(null);
  const [seeking, setSeeking] = useState(false);
  const phone = useRef<Phone | null>(null);
  const from = here ?? shop.from;
  const change = (changes: Partial<Shop>) => setShop((old) => ({ ...old, ...changes }));

  // The address bar always holds the map on screen.
  useEffect(() => {
    window.history.replaceState(window.history.state, "", `/shop${shopQuery(shop)}`);
  }, [shop]);

  useEffect(() => {
    document.title = `${t("shop.title")} · teetang.art`;
  }, [t]);

  const key =
    shop.shop && from
      ? JSON.stringify(here ? [false, here, shop.shop] : [shop.free, from, ...shop.via, shop.shop])
      : "";
  const tell = useRef(t);
  /** The road being followed, for the phone's own news to be held against. */
  const onWay = useRef<Road | null>(null);
  const unfollow = useCallback(() => {
    phone.current?.stop();
    phone.current = null;
    onWay.current = null;
    setHere(null);
    setSeeking(false);
  }, []);
  // One and the same for the whole visit: the tour stops when it changes.
  const play = useCallback(
    (on: boolean) => {
      setPlaying(on);
      if (on) return;
      setFilm(false);
      unfollow();
    },
    [unfollow],
  );
  useEffect(() => {
    tell.current = t;
  });
  useEffect(() => () => phone.current?.stop(), []);
  useEffect(() => {
    if (!key) return;
    let cancelled = false;
    const [free, ...spots] = JSON.parse(key) as [boolean, ...Spot[]];
    const stops = spots.map(({ lon, lat }): Point => [lon, lat]);
    void (free ? Promise.resolve(drawnRoad(stops)) : fetchRoad(stops)).then((road) => {
      if (cancelled) return;
      if (road || !phone.current) return setFound({ key, points: road?.points ?? stops, road });
      // Better the old way than none; without one there is nothing to follow.
      notify(tell.current("shop.noRoad"), { tone: "error" });
      if (!onWay.current) unfollow();
    });
    return () => {
      cancelled = true;
    };
  }, [key, unfollow]);

  const way = found && (found.key === key || (here && playing)) ? found : null;
  useEffect(() => {
    onWay.current = here ? (way?.road ?? null) : null;
  }, [here, way]);
  const distance = useMemo(() => (way ? distanceText(measure(way.points).pop()!) : ""), [way]);
  const title = shop.name.trim() || t("shop.defaultName");
  const fromLabel = here ? t("shop.here") : shop.landmark.trim() || t("shop.defaultFrom");

  const place = (kind: PinKind, spot: Spot) =>
    change(kind === "shop" ? { shop: spot } : { from: spot });

  const lead = (via: Spot[]) => {
    if (via.length > MOST_VIA) return notify(t("shop.viaFull"));
    change({ via });
  };

  const pick = (spot: Spot) => {
    // A touch while the tour plays is not a new pin.
    if (playing) return;
    if (picking === "via") return lead([...shop.via, spot]);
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

  // Starts from where the phone is, and finds a new way when it leaves this one.
  const follow = () => {
    const began = Date.now();
    let asked = 0;
    let lost = 0;
    const lead = ({ spot: [lon, lat] }: Fix) => {
      asked = Date.now();
      lost = 0;
      setHere({ lat, lon });
    };
    const first = window.setTimeout(() => {
      if (!asked && led.fix) lead(led.fix);
    }, WAIT * 1000);
    setSeeking(true);
    const led = followPhone(
      (fix) => {
        const now = Date.now();
        if (!asked) {
          if (fix.within <= SURE || now - began > WAIT * 1000) lead(fix);
          return;
        }
        const road = onWay.current;
        if (!road) return;
        const { off } = nearestOn(road.points, measure(road.points), fix.spot);
        if (off < Math.max(ASTRAY, fix.within * 1.5)) lost = 0;
        else if (!lost) lost = now;
        else if (now - lost > PATIENCE * 1000 && now - asked > AGAIN * 1000) lead(fix);
      },
      () => {
        notify(t("plate.locateFailed"), { tone: "error" });
        unfollow();
      },
    );
    const { stop } = led;
    phone.current = {
      get fix() {
        return led.fix;
      },
      get heading() {
        return led.heading;
      },
      stop() {
        window.clearTimeout(first);
        stop();
      },
    };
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

  // The tour begins by itself once the way from here is known.
  const led = here && way?.road ? way.key : "";
  const [started, setStarted] = useState("");
  if (led !== started) {
    setStarted(led);
    if (led) {
      setSeeking(false);
      setPlaying(true);
    }
  }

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
        <section className="shop-stage" data-playing={playing || undefined}>
          <ShopMap
            mapRef={mapRef}
            shop={shop.shop}
            from={from}
            shopLabel={title}
            fromLabel={fromLabel}
            way={way?.points ?? NO_WAY}
            straight={way ? !way.road : false}
            tilted={shop.tilted || playing}
            via={here ? NO_VIA : shop.via}
            locked={playing}
            icon={shop.icon}
            viaLabel={t("shop.viaRemove")}
            onVia={lead}
            onPick={pick}
            onMove={place}
          />
          {way?.road && shop.shop && (
            <ShopTour
              mapRef={mapRef}
              road={way.road}
              shop={shop.shop}
              ride={shop.ride}
              onRide={(ride) => change({ ride })}
              shopName={title}
              icon={shop.icon}
              pitch={shop.tilted ? TILT : 0}
              playing={playing}
              onPlaying={play}
              phone={here ? phone : undefined}
              film={film}
              onFilm={setFilm}
              filming={filming}
              onFilming={setFilming}
            />
          )}
          {!playing && shop.shop && (
            <button type="button" className="shop-lead" disabled={seeking} onClick={follow}>
              <Compass size={20} /> {t(seeking ? "shop.finding" : "shop.lead")}
            </button>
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

        <section className="shop-panel" inert={filming}>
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
          {shop.shop && (
            <Link
              className="shop-button"
              to={`/area${areaQuery({ ...shop.shop, name: shop.name })}`}
            >
              <MapPinned size={20} /> {t("area.open")}
            </Link>
          )}
          <p className="shop-status" role="status">
            {way &&
              (!way.road
                ? t("shop.noRoad")
                : `${t("shop.from")} ${fromLabel} · ${distance} ${t(shop.free ? "shop.byDrawn" : "shop.byRoad")}`)}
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
            {key && (
              <button
                type="button"
                data-kind="from"
                aria-pressed={picking === "via"}
                onClick={() => setPicking("via")}
              >
                {t("shop.route")}
              </button>
            )}
          </div>
          <p className="shop-hint">
            {t(
              picking === "shop"
                ? "shop.tapShop"
                : picking === "from"
                  ? "shop.tapFrom"
                  : "shop.tapVia",
            )}
          </p>
          {picking === "via" && (
            <>
              <label className="shop-check">
                <input
                  type="checkbox"
                  checked={!shop.free}
                  onChange={(event) => change({ free: !event.target.checked })}
                />
                {t("shop.follow")}
              </label>
              <div className="shop-row">
                <button
                  type="button"
                  className="shop-button"
                  disabled={!shop.via.length}
                  onClick={() => lead(shop.via.slice(0, -1))}
                >
                  <Undo2 size={20} /> {t("shop.viaUndo")}
                </button>
                <button
                  type="button"
                  className="shop-button"
                  disabled={!shop.via.length}
                  onClick={() => lead([])}
                >
                  {t("shop.viaClear")}
                </button>
              </div>
            </>
          )}
          <div className="shop-row">
            <PlaceSearch label={t("shop.search")} near={shop.shop ?? shop.from} onFound={pick} />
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

          <div className="shop-choice" role="group" aria-label={t("shop.icon")}>
            <span>{t("shop.icon")}</span>
            {SHOP_ICONS.map((icon, index) => (
              <button
                key={icon}
                type="button"
                aria-label={`${t("shop.icon")} ${index + 1}`}
                aria-pressed={shop.icon === icon}
                onClick={() => change({ icon })}
              >
                <svg viewBox="0 0 24 24" className="shop-drawing" width={20} height={20}>
                  <path d={DRAWINGS[icon]} />
                </svg>
              </button>
            ))}
          </div>
          <div className="shop-field">
            <span>{t("shop.ride")}</span>
            <RidePicker value={shop.ride} onChange={(ride) => change({ ride })} />
          </div>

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
          {way?.road && !here && (
            <button
              type="button"
              className="shop-button"
              disabled={film}
              onClick={() => {
                setFilm(true);
                setPlaying(true);
              }}
            >
              <Video size={20} /> {t("shop.film")}
            </button>
          )}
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
