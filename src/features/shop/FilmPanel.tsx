/** Makes a video of the way: its shape and quality, how far it is, and the finished film. */
import { useEffect, useRef, useState, type RefObject } from "react";
import type { Map as MaplibreMap } from "maplibre-gl";
import { Download, Video, X } from "lucide-react";
import { useI18n } from "@/context/i18n/context";
import { triggerDownloadBlob } from "@/services/export/fileDownloader";
import { notify } from "@/services/notify";
import type { Rig, Shape, Size } from "./film";
import type { Spot } from "./shopLink";
import { STANDS, type Road } from "./tour";

const SHAPES = ["wide", "tall", "square"] as const;
const SIZES = [
  ["hd", "Full HD"],
  ["4k", "4K"],
] as const;

interface FilmPanelProps {
  mapRef: RefObject<MaplibreMap | null>;
  rig: RefObject<Rig | null>;
  road: Road;
  shop: Spot;
  shopName: string;
  /** The drawing on the shop's pin, and its colour. */
  icon: string;
  colour: string;
  /** How long the way takes. */
  seconds: number;
  onFilming: (filming: boolean) => void;
  onClose: () => void;
}

const minutes = (seconds: number) => {
  const whole = Math.round(seconds);
  return `${Math.floor(whole / 60)}:${String(whole % 60).padStart(2, "0")}`;
};

export default function FilmPanel(props: FilmPanelProps) {
  const { mapRef, rig, road, shop, shopName, icon, colour, seconds, onFilming, onClose } = props;
  const { t } = useI18n();
  const [shape, setShape] = useState<Shape>(() =>
    window.innerWidth < window.innerHeight ? "tall" : "wide",
  );
  const [size, setSize] = useState<Size>("hd");
  const [words, setWords] = useState(true);
  /** The sizes this browser can write, once it has been asked. */
  const [able, setAble] = useState<Size[] | null>(null);
  const [part, setPart] = useState<number | null>(null);
  const [made, setMade] = useState<{ url: string; name: string } | null>(null);
  const picture = useRef<HTMLCanvasElement>(null);
  const work = useRef<AbortController | null>(null);

  useEffect(() => () => work.current?.abort(), []);
  useEffect(() => {
    if (made) return () => URL.revokeObjectURL(made.url);
  }, [made]);

  useEffect(() => {
    let gone = false;
    import("./film")
      .then(({ codecFor }) =>
        Promise.all(SIZES.map(async ([key]) => ((await codecFor(shape, key)) ? [key] : []))),
      )
      .catch(() => [])
      .then((found) => {
        if (!gone) setAble(found.flat());
      });
    return () => {
      gone = true;
    };
  }, [shape]);
  const chosen = able && !able.includes(size) ? "hd" : size;

  const make = async () => {
    const map = mapRef.current;
    if (!map || !rig.current || !picture.current) return;
    const { signal } = (work.current = new AbortController());
    setPart(0);
    onFilming(true);
    try {
      const { makeFilm } = await import("./film");
      const blob = await makeFilm({
        map,
        rig: rig.current,
        road,
        shop,
        shopName,
        icon,
        colour,
        shape,
        size: chosen,
        seconds,
        words: words
          ? { turn: (turn) => t(`shop.turn.${turn}`), arrived: t("shop.arrived") }
          : null,
        canvas: picture.current,
        onProgress: setPart,
        signal,
      });
      const name = `shop-directions.${blob.type === "video/mp4" ? "mp4" : "webm"}`;
      setMade({ url: URL.createObjectURL(blob), name });
      await triggerDownloadBlob(blob, name);
    } catch {
      if (!signal.aborted) notify(t("shop.film.failed"), { tone: "error" });
    } finally {
      setPart(null);
      onFilming(false);
    }
  };

  if (made)
    return (
      <div className="shop-film" role="dialog" aria-label={t("shop.film")}>
        <strong>{t("shop.film.ready")}</strong>
        <video src={made.url} controls playsInline muted loop autoPlay />
        <div className="shop-film__row">
          <a href={made.url} download={made.name}>
            <Download size={20} /> {t("shop.film.download")}
          </a>
          <button type="button" onClick={() => setMade(null)}>
            {t("shop.film.again")}
          </button>
          <button type="button" onClick={onClose}>
            {t("shop.close")}
          </button>
        </div>
      </div>
    );

  return (
    <>
      <div className="shop-film" role="dialog" aria-label={t("shop.film")} hidden={part === null}>
        <strong>
          {t("shop.film.making")} {Math.floor((part ?? 0) * 100)}%
        </strong>
        <canvas ref={picture} />
        <progress value={part ?? 0} aria-label={t("shop.film.making")} />
        <p>{t("shop.film.wait")}</p>
        <button type="button" onClick={() => work.current?.abort()}>
          {t("shop.film.cancel")}
        </button>
      </div>
      {part === null && (
        <div className="shop-settings" role="dialog" aria-label={t("shop.film")}>
          <div className="shop-settings__row">
            <strong>{t("shop.film")}</strong>
            <button type="button" onClick={onClose} aria-label={t("shop.close")}>
              <X size={18} />
            </button>
          </div>
          {able?.length === 0 ? (
            <p>{t("shop.film.none")}</p>
          ) : (
            <>
              <div className="shop-choice" role="group" aria-label={t("shop.film.shape")}>
                <span>{t("shop.film.shape")}</span>
                {SHAPES.map((value) => (
                  <button
                    key={value}
                    type="button"
                    aria-pressed={shape === value}
                    onClick={() => setShape(value)}
                  >
                    {t(`shop.film.${value}`)}
                  </button>
                ))}
              </div>
              <div className="shop-choice" role="group" aria-label={t("shop.film.quality")}>
                <span>{t("shop.film.quality")}</span>
                {SIZES.map(([value, label]) => (
                  <button
                    key={value}
                    type="button"
                    aria-pressed={chosen === value}
                    disabled={able !== null && !able.includes(value)}
                    onClick={() => setSize(value)}
                  >
                    {label}
                  </button>
                ))}
              </div>
              <label className="shop-settings__check">
                <input
                  type="checkbox"
                  checked={words}
                  onChange={(event) => setWords(event.target.checked)}
                />
                {t("shop.film.words")}
              </label>
              <p>
                {t("shop.film.length")} {minutes(STANDS[0] + seconds + STANDS[1])}.{" "}
                {t("shop.film.hint")}
              </p>
              <button
                type="button"
                className="shop-film__make"
                disabled={!able}
                onClick={() => void make()}
              >
                <Video size={20} /> {t("shop.film.make")}
              </button>
            </>
          )}
        </div>
      )}
    </>
  );
}
