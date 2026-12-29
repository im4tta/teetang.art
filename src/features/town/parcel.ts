/** A plan as a piece of text that fits in a link, and back again. */
import {
  fitChange,
  STYLES,
  type Change,
  type Kind,
  type Style,
  type Thing,
  type Work,
} from "./plan";

const KINDS: Kind[] = ["house", "tower", "tree", "bridge"];
const MOST_THINGS = 600;
const COLOUR = /^#[0-9a-f]{6}$/i;

const through = async (bytes: BlobPart, stream: GenericTransformStream) =>
  new Uint8Array(await new Response(new Blob([bytes]).stream().pipeThrough(stream)).arrayBuffer());

const SIDES = ["x", "z", "turn", "wide", "deep", "high"] as const;

export async function pack({ changes, added }: Work): Promise<string> {
  const short = <T extends object>(thing: T) =>
    Object.fromEntries(
      Object.entries(thing).map(([key, value]) => [
        key,
        typeof value === "number" ? Math.round(value * 10) / 10 : (value as unknown),
      ]),
    );
  const text = JSON.stringify({
    c: Object.fromEntries(Object.entries(changes).map(([id, change]) => [id, short(change)])),
    a: added.map(short),
  });
  const bytes = await through(text, new CompressionStream("deflate-raw"));
  let letters = "";
  for (const byte of bytes) letters += String.fromCharCode(byte);
  return btoa(letters).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

/** Only what can be built is taken from a link: anyone may have written it. */
function shapeOf(value: unknown): Change {
  const from = (value ?? {}) as Record<string, unknown>;
  const shape: Change = {};
  for (const side of SIDES) {
    const size = from[side];
    if (typeof size === "number" && Number.isFinite(size) && Math.abs(size) < 1e5) shape[side] = size; // prettier-ignore
  }
  for (const part of ["wall", "roof"] as const) {
    const colour = from[part];
    if (typeof colour === "string" && COLOUR.test(colour)) shape[part] = colour;
  }
  const style = from.style as Style;
  if (style === "road" || STYLES.includes(style as (typeof STYLES)[number])) shape.style = style;
  if (from.gone === true) shape.gone = true;
  return fitChange(shape);
}

export async function unpack(text: string): Promise<Work | null> {
  try {
    if (text.length > 60_000) return null;
    const letters = atob(text.replace(/-/g, "+").replace(/_/g, "/"));
    const bytes = await through(
      Uint8Array.from(letters, (letter) => letter.charCodeAt(0)),
      new DecompressionStream("deflate-raw"),
    );
    if (bytes.length > 1_000_000) return null;
    const { c, a } = JSON.parse(new TextDecoder().decode(bytes)) as { c: object; a: unknown[] };
    const added = a.slice(0, MOST_THINGS).flatMap((each): Thing[] => {
      const { id, kind, palm } = each as Thing;
      const shape = shapeOf(each);
      if (typeof id !== "string" || !KINDS.includes(kind)) return [];
      if (SIDES.some((side) => shape[side] === undefined)) return [];
      return [{ ...(shape as Thing), id: id.slice(0, 40), kind, ...(palm === true && { palm }) }];
    });
    const changes = Object.entries(c)
      .slice(0, MOST_THINGS)
      .map(([id, change]): [string, Change] => [id.slice(0, 80), shapeOf(change)]);
    return { changes: Object.fromEntries(changes), added };
  } catch {
    return null;
  }
}

/** A short name for a plan, the same each time it is opened. */
export function keyOf(text: string) {
  let sum = 5381;
  for (let i = 0; i < text.length; i++) sum = (sum * 33 + text.charCodeAt(i)) >>> 0;
  return sum.toString(36);
}
