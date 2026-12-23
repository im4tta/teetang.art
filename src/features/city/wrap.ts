/** Breaking a label over lines, in Khmer too, which has no spaces between words. */

// Newer than the language version the app is written against.
interface Words {
  segment(text: string): Iterable<{ segment: string }>;
}
const { Segmenter } = Intl as unknown as {
  Segmenter?: new (lang: string, options: { granularity: "word" }) => Words;
};
const words = Segmenter ? new Segmenter("km", { granularity: "word" }) : null;

/** Whole letters: Khmer signs must not come apart. */
const lettersOf = (text: string) => text.match(/\P{M}(?:\u17d2.|\p{M})*/gu) ?? [text];

/** Pieces a line may end after: at spaces, and between words where a piece is too long. */
function piecesOf(text: string, fits: (text: string) => boolean): string[] {
  return text
    .split(/(?<= )/)
    .flatMap((piece) =>
      fits(piece.trim()) || !words
        ? [piece]
        : Array.from(words.segment(piece), ({ segment }) => segment),
    );
}

/** At most `most` lines that fit; what is left over ends in "…". */
export function wrap(text: string, fits: (text: string) => boolean, most: number): string[] {
  const lines: string[] = [];
  let line = "";
  const pieces = piecesOf(text, fits);
  for (let k = 0; k < pieces.length; k++) {
    if (!line || fits((line + pieces[k]).trim())) {
      line += pieces[k];
      continue;
    }
    if (lines.length === most - 1) {
      line += pieces.slice(k).join("");
      break;
    }
    lines.push(line.trim());
    line = pieces[k];
  }
  lines.push(line.trim());
  return lines.map((whole) => {
    if (fits(whole)) return whole;
    const letters = lettersOf(whole);
    while (letters.length > 1 && !fits(`${letters.join("")}…`)) letters.pop();
    return `${letters.join("").trim()}…`;
  });
}
