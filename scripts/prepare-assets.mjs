// Copia MediaPipe (librería, WebAssembly y modelo de manos) dentro de www/
// para que la app funcione sin internet. Se ejecuta después de `npm install`.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const www = path.join(root, 'www');
const out = path.join(www, 'mediapipe');
const MODEL_URL = 'https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task';

function copyDir(from, to) {
  fs.mkdirSync(to, { recursive: true });
  for (const name of fs.readdirSync(from)) {
    const src = path.join(from, name);
    const dst = path.join(to, name);
    if (fs.statSync(src).isDirectory()) copyDir(src, dst);
    else fs.copyFileSync(src, dst);
  }
}

const mp = path.join(root, 'node_modules', '@mediapipe', 'tasks-vision');
if (!fs.existsSync(mp)) {
  console.error('Falta @mediapipe/tasks-vision. Ejecuta primero: npm install');
  process.exit(1);
}
fs.mkdirSync(out, { recursive: true });

const bundle = fs.readdirSync(mp).find((f) => /^vision_bundle.*\.mjs$/.test(f));
if (!bundle) { console.error('No encontré vision_bundle.mjs en @mediapipe/tasks-vision'); process.exit(1); }
fs.copyFileSync(path.join(mp, bundle), path.join(out, 'vision_bundle.mjs'));
copyDir(path.join(mp, 'wasm'), path.join(out, 'wasm'));
console.log('✓ MediaPipe copiado a www/mediapipe');

const modelPath = path.join(out, 'hand_landmarker.task');
if (!fs.existsSync(modelPath) || fs.statSync(modelPath).size < 1_000_000) {
  console.log('Descargando el modelo de manos…');
  const res = await fetch(MODEL_URL);
  if (!res.ok) { console.error('No se pudo descargar el modelo: HTTP ' + res.status); process.exit(1); }
  fs.writeFileSync(modelPath, Buffer.from(await res.arrayBuffer()));
}
console.log('✓ Modelo listo (' + Math.round(fs.statSync(modelPath).size / 1024) + ' KB)');

// Puente de Capacitor para usar los plugins nativos (voz) sin empaquetador
const capCore = path.join(root, 'node_modules', '@capacitor', 'core', 'dist', 'capacitor.js');
if (fs.existsSync(capCore)) {
  fs.copyFileSync(capCore, path.join(www, 'capacitor.js'));
  console.log('✓ capacitor.js copiado');
}

fs.writeFileSync(path.join(www, 'config.js'), `// Generado por scripts/prepare-assets.mjs: MediaPipe se carga desde la app, sin internet.
window.APP_CONFIG = {
  visionBundle: './mediapipe/vision_bundle.mjs',
  wasmBase: './mediapipe/wasm',
  model: './mediapipe/hand_landmarker.task'
};
`);
console.log('✓ www/config.js apunta a los archivos locales');
