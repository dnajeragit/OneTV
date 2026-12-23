import { cp, mkdir } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const projectRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const webOutput = path.join(projectRoot, 'www');
const hlsSource = path.join(projectRoot, 'node_modules', 'hls.js', 'dist', 'hls.min.js');
const capacitorSource = path.join(projectRoot, 'node_modules', '@capacitor', 'core', 'dist', 'capacitor.js');
const videoPlayerSource = path.join(projectRoot, 'node_modules', '@capgo', 'capacitor-video-player', 'dist', 'plugin.js');

await mkdir(path.join(webOutput, 'vendor'), { recursive: true });
await mkdir(path.join(projectRoot, 'vendor'), { recursive: true });

for (const file of ['index.html', 'manifest.webmanifest']) {
  await cp(path.join(projectRoot, file), path.join(webOutput, file));
}

for (const directory of ['src', 'styles', 'icons']) {
  await cp(path.join(projectRoot, directory), path.join(webOutput, directory), { recursive: true });
}

await cp(hlsSource, path.join(webOutput, 'vendor', 'hls.min.js'));
await cp(hlsSource, path.join(projectRoot, 'vendor', 'hls.min.js'));
await cp(capacitorSource, path.join(webOutput, 'vendor', 'capacitor.js'));
await cp(capacitorSource, path.join(projectRoot, 'vendor', 'capacitor.js'));
await cp(videoPlayerSource, path.join(webOutput, 'vendor', 'capacitor-video-player.js'));
await cp(videoPlayerSource, path.join(projectRoot, 'vendor', 'capacitor-video-player.js'));

console.log(`OneTV web assets and native plugin bridge prepared in ${webOutput}`);
