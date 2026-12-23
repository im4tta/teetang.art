import type { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";

/**
 * Ends the glide after a flick or a spin, leaving the camera where it is now.
 * Otherwise what is left of it turns the map on after the camera has been placed.
 */
export function stopGlide(controls: OrbitControls) {
  const { object: camera, target, enableDamping } = controls;
  const position = camera.position.clone();
  const middle = target.clone();
  // Without damping, one update uses up all the movement that is left.
  controls.enableDamping = false;
  controls.update();
  controls.enableDamping = enableDamping;
  camera.position.copy(position);
  target.copy(middle);
}
