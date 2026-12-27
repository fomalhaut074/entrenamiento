// Convierte public/icono.svg en los PNG que pide Android. Solo hace falta si cambias el icono.
import { chromium } from 'playwright-core';
import { readFile } from 'node:fs/promises';
const svg = await readFile('public/icono.svg', 'utf8');
const nav = await chromium.launch({ channel: 'chrome' });
for (const [nombre, lado] of [['icono-192', 192], ['icono-512', 512], ['icono-maskable', 512]]) {
  const p = await nav.newPage({ viewport: { width: lado, height: lado } });
  await p.setContent(`<style>body{margin:0}svg{display:block;width:100vw;height:100vh}</style>${svg}`);
  await p.screenshot({ path: `public/${nombre}.png` });
}
await nav.close();
