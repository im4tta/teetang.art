/** Rivers and ponds that ripple and give the sky back, drawn under the streets and bridges. */
import { classifyRings, VectorTile } from "@mapbox/vector-tile";
import Pbf from "pbf";
import {
  BufferGeometry,
  Color,
  DoubleSide,
  Float32BufferAttribute,
  LinearSRGBColorSpace,
  ShaderMaterial,
  ShapeUtils,
  Vector2,
  Vector3,
} from "three";

export function waterSurface(tile: ArrayBuffer, place: (x: number, y: number) => [number, number]) {
  const { water } = new VectorTile(new Pbf(tile)).layers;
  const spots: number[] = [];
  for (let i = 0; water && i < water.length; i++)
    for (const rings of classifyRings(water.feature(i).loadGeometry())) {
      const flat = rings.map((ring) =>
        ring.slice(0, -1).map((p) => {
          // Tiles overlap a little; two waters over each other would show.
          const part = (v: number) => Math.min(1, Math.max(0, v / water.extent));
          return new Vector2(...place(part(p.x), part(p.y)));
        }),
      );
      if (flat[0]!.length < 3) continue;
      const points = flat.flat();
      for (const face of ShapeUtils.triangulateShape(flat[0]!, flat.slice(1)))
        for (const n of face) spots.push(points[n]!.x, 0, points[n]!.y);
    }
  if (!spots.length) return null;
  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new Float32BufferAttribute(spots, 3));
  return geometry;
}

/** A colour as it is on the screen, not as light is counted. */
export const seen = (colour: string) => new Color().setStyle(colour, LinearSRGBColorSpace);

export function waterMaterial() {
  return new ShaderMaterial({
    side: DoubleSide,
    transparent: true,
    depthTest: false,
    depthWrite: false,
    uniforms: {
      eye: { value: new Vector3() },
      here: { value: new Vector3() },
      sun: { value: new Vector3(0, 1, 0) },
      top: { value: new Color() },
      low: { value: new Color() },
      glint: { value: new Color() },
      time: { value: 0 },
    },
    vertexShader: `
      varying vec3 at;
      void main() {
        at = position;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }`,
    fragmentShader: `
      uniform vec3 eye, here, sun, top, low, glint;
      uniform float time;
      varying vec3 at;
      vec2 wave(vec2 p, vec2 way, float size, float speed) {
        return way * cos(dot(p, way) * size + time * speed);
      }
      void main() {
        vec3 look = eye - at;
        float far = length(look);
        look /= far;
        // Small waves run together far away.
        float dot_ = max(fwidth(at.x), fwidth(at.z));
        float calm = 1.0 - smoothstep(0.3, 1.6, dot_);
        float broad = 1.0 - smoothstep(2.0, 9.0, dot_);
        vec2 p = at.xz + 6.0 * sin(at.zx * 0.021) + 2.5 * sin(at.zx * vec2(0.083, 0.067) + time * 0.2);
        vec2 slope = wave(p, vec2(0.8, 0.6), 0.21, 0.9) * 0.05 * broad
          + wave(p, vec2(-0.5, 0.86), 0.43, 1.3) * 0.045 * mix(calm, broad, 0.3)
          + wave(p, vec2(0.96, -0.28), 1.1, 2.1) * 0.035 * calm
          + wave(p, vec2(0.3, 0.95), 2.3, 2.9) * 0.03 * calm;
        vec3 up = normalize(vec3(slope.x, 1.0, slope.y) );
        float mirror = 0.06 + 0.94 * pow(1.0 - max(dot(look, up), 0.0), 4.0);
        vec3 back = reflect(-look, up);
        vec3 sky = mix(low, top, clamp(back.y * 1.6, 0.0, 1.0));
        vec3 deep = vec3(0.36, 0.43, 0.39) * (0.94 + 0.9 * slope.x);
        vec3 colour = mix(deep, sky, min(0.7, mirror + 0.08));
        colour += glint * pow(max(dot(back, sun), 0.0), 260.0) * 0.9;
        float fade = 1.0 - smoothstep(900.0, 1500.0, distance(at, here));
        gl_FragColor = vec4(colour, fade);
      }`,
  });
}
