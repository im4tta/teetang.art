/** Showing a plan to people: now, then as it is planned, with a flight round it to watch or save. */
import { useEffect, useRef, useState } from "react";
import { Clapperboard, Square, X } from "lucide-react";
import { useI18n } from "@/context/i18n/context";
import { triggerDownloadBlob } from "@/services/export/fileDownloader";
import { notify } from "@/services/notify";
import type { Work } from "./plan";
import type { TownScene } from "./TownScene";

export default function TownShow({
  scene,
  work,
  title,
  credit,
  planned: later,
  onEnd,
}: {
  scene: TownScene;
  work: Work;
  title: string;
  credit: string;
  /** What the plan is called once it stands. */
  planned: string;
  onEnd: () => void;
}) {
  const { t } = useI18n();
  const [planned, setPlanned] = useState(false);
  const [part, setPart] = useState<number | null>(null);
  const picture = useRef<HTMLCanvasElement>(null);
  const stop = useRef<AbortController | null>(null);

  useEffect(() => {
    scene.play(work, setPlanned);
    return () => {
      stop.current?.abort();
      scene.end();
    };
  }, [scene, work]);

  const film = async () => {
    const asked = new AbortController();
    stop.current = asked;
    setPart(0);
    const awake = await navigator.wakeLock?.request("screen").catch(() => null);
    try {
      const { makeTownFilm } = await import("./film");
      const made = await makeTownFilm({
        scene,
        work,
        canvas: picture.current!,
        shape: window.innerHeight > window.innerWidth ? "tall" : "wide",
        words: { title, credit, now: t("town.now"), planned: later },
        onProgress: setPart,
        signal: asked.signal,
      });
      await triggerDownloadBlob(made, `town.${made.type.includes("mp4") ? "mp4" : "webm"}`);
    } catch {
      if (!asked.signal.aborted) notify(t("town.noFilm"), { tone: "error" });
    } finally {
      void awake?.release();
      // It may have been left meanwhile.
      if (stop.current === asked && picture.current) {
        stop.current = null;
        setPart(null);
        scene.play(work, setPlanned);
      }
    }
  };

  return (
    <div className="town-show">
      <canvas ref={picture} hidden={part === null} />
      {part === null && (
        <p className="town-card" role="status">
          <strong>{title}</strong>
          <span data-planned={planned}>{planned ? later : t("town.now")}</span>
        </p>
      )}
      <div className="town-show__bar">
        {part === null ? (
          <>
            <button type="button" onClick={() => void film()}>
              <Clapperboard size={18} /> {t("town.film")}
            </button>
            <button type="button" onClick={onEnd}>
              <Square size={16} /> {t("town.stop")}
            </button>
          </>
        ) : (
          <>
            <progress value={part} aria-label={t("town.film")} />
            <b>{Math.round(part * 100)}%</b>
            <button type="button" onClick={() => stop.current?.abort()}>
              <X size={18} /> {t("town.cancel")}
            </button>
          </>
        )}
      </div>
    </div>
  );
}
