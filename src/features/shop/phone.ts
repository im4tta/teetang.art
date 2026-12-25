/** Where the phone is and which way it points, from its own GPS and compass. */
import type { Point } from "./tour";

export interface Fix {
  spot: Point;
  /** Metres the true spot may be off. */
  within: number;
  /** Metres a second, when the phone knows. */
  speed: number | null;
}
export interface Phone {
  fix: Fix | null;
  /** Degrees clockwise from north, or nothing without a compass. */
  heading: number | null;
  stop: () => void;
}
type Turn = Pick<DeviceOrientationEvent, "alpha" | "beta" | "gamma" | "absolute"> & {
  /** Safari's own reading, already clockwise from north. */
  webkitCompassHeading?: number;
  webkitCompassAccuracy?: number;
};
/** On foot the compass tells the way one faces; above this speed the movement does, better. */
const DRIVING = 3;

/** The heading of a phone held flat, upright or anything between; `screen` is how far its picture is turned. */
export function compassHeading(turn: Turn, screen = 0) {
  const { alpha, beta, gamma, webkitCompassHeading: ready } = turn;
  if (typeof ready === "number")
    return ready < 0 || (turn.webkitCompassAccuracy ?? 0) < 0 ? null : (ready + screen + 360) % 360;
  if (!turn.absolute || alpha === null || beta === null || gamma === null) return null;
  const [a, b, c] = [alpha, beta, gamma].map((v) => (v * Math.PI) / 180) as [
    number,
    number,
    number,
  ];
  // The direction in the phone that is level while it is only tipped up or down.
  const aside = -Math.sin(b) * Math.sin(c);
  const on = Math.cos(b) ** 2 + Math.sin(b) ** 2 * Math.cos(c);
  const east = aside * Math.cos(a) - on * Math.sin(a);
  const north = aside * Math.sin(a) + on * Math.cos(a);
  return ((Math.atan2(east, north) * 180) / Math.PI + screen + 720) % 360;
}

/**
 * Starts listening. Call it straight from a tap: iPhones ask for the compass only then.
 * `onFix` gets every new spot; `onFail` is told when there will be none.
 */
export function followPhone(onFix: (fix: Fix) => void, onFail: () => void): Phone {
  let course: number | null = null;
  let compass: number | null = null;
  const settle = () => {
    phone.heading = course ?? compass;
  };
  const turn = (event: Event) => {
    const angle = window.screen.orientation?.angle ?? 0;
    compass = compassHeading(event as DeviceOrientationEvent as Turn, angle) ?? compass;
    settle();
  };
  // Chrome keeps the true north in an event of its own.
  const events = ["deviceorientationabsolute", "deviceorientation"];
  const listen = () => {
    if (!stopped) events.forEach((name) => window.addEventListener(name, turn));
  };
  let stopped = false;
  let end = () => {};
  const phone: Phone = {
    fix: null,
    heading: null,
    stop() {
      stopped = true;
      end();
      events.forEach((name) => window.removeEventListener(name, turn));
    },
  };

  const sensor = window.DeviceOrientationEvent as
    (typeof DeviceOrientationEvent & { requestPermission?: () => Promise<string> }) | undefined;
  // Some browsers have the question but need no answer; an iPhone sends nothing before it.
  if (sensor?.requestPermission)
    sensor.requestPermission().then(
      (answer) => answer === "granted" && listen(),
      () => undefined,
    );
  if (!sensor?.requestPermission || !/iP(hone|ad|od)/.test(navigator.userAgent)) listen();

  if (!navigator.geolocation) {
    onFail();
    return phone;
  }
  const watch = navigator.geolocation.watchPosition(
    ({ coords }) => {
      const fast = (coords.speed ?? 0) > DRIVING;
      course = fast && Number.isFinite(coords.heading) ? coords.heading : null;
      settle();
      phone.fix = {
        spot: [coords.longitude, coords.latitude],
        within: coords.accuracy,
        speed: coords.speed,
      };
      onFix(phone.fix);
    },
    ({ code }) => {
      // Under a roof the phone keeps trying; without leave it never will.
      if (code === 1 || !phone.fix) onFail();
    },
    { enableHighAccuracy: true, maximumAge: 1000, timeout: 20_000 },
  );
  end = () => navigator.geolocation.clearWatch(watch);
  return phone;
}
