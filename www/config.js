// Dónde cargar MediaPipe. Esta versión usa internet (CDN).
// Al compilar la app de Android, scripts/prepare-assets.mjs reemplaza este archivo
// para que todo se cargue desde la carpeta ./mediapipe y funcione sin conexión.
window.APP_CONFIG = {
  visionBundle: 'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.14/vision_bundle.mjs',
  wasmBase: 'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.14/wasm',
  model: 'https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task'
};
