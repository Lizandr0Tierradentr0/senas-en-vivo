// Agrega al proyecto Android los permisos de cámara y micrófono, y declara los
// servicios de voz que usa la app (Android 11+ exige declararlos en <queries>).
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const manifestPath = path.join(root, 'android', 'app', 'src', 'main', 'AndroidManifest.xml');
if (!fs.existsSync(manifestPath)) {
  console.error('No existe android/. Ejecuta primero: npx cap add android');
  process.exit(1);
}
let xml = fs.readFileSync(manifestPath, 'utf8');

const permissions = [
  '<uses-permission android:name="android.permission.CAMERA" />',
  '<uses-permission android:name="android.permission.RECORD_AUDIO" />',
  '<uses-permission android:name="android.permission.MODIFY_AUDIO_SETTINGS" />',
  '<uses-feature android:name="android.hardware.camera" android:required="false" />'
];
const queries = `    <queries>
        <intent><action android:name="android.speech.RecognitionService" /></intent>
        <intent><action android:name="android.intent.action.TTS_SERVICE" /></intent>
    </queries>
`;

let added = 0;
for (const p of permissions) {
  const name = p.match(/android:name="([^"]+)"/)[1];
  if (!xml.includes(name)) {
    xml = xml.replace('</manifest>', '    ' + p + '\n</manifest>');
    added++;
  }
}
if (!xml.includes('<queries>')) {
  xml = xml.replace(/(\s*)<application/, '\n' + queries + '$1<application');
  added++;
}
fs.writeFileSync(manifestPath, xml);
console.log(added ? `✓ AndroidManifest.xml actualizado (${added} cambios)` : '✓ AndroidManifest.xml ya estaba listo');
