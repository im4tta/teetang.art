import { LETTER_SIZE, NORTH_COLORS, northMark } from "./north";

/** The needle with its N, in the middle of its own coordinates (radius 1). */
export default function NorthNeedle({
  angle,
  ink = NORTH_COLORS.ink,
}: {
  angle: number;
  ink?: string;
}) {
  const { north, south, letter } = northMark(angle);
  return (
    <g data-north={angle}>
      <polygon points={north.join(" ")} fill={NORTH_COLORS.north} />
      <polygon points={south.join(" ")} fill={NORTH_COLORS.south} />
      <text
        x={letter[0]}
        y={letter[1] + LETTER_SIZE * 0.36}
        fontSize={LETTER_SIZE}
        fontWeight={800}
        fontFamily="Inter, system-ui, sans-serif"
        textAnchor="middle"
        fill={ink}
      >
        N
      </text>
    </g>
  );
}
