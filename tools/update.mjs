// Holt die Vereinsdaten von bskv.sportwinner.de (wie die Android-App) und schreibt stand.json.
// Läuft in GitHub Actions mit Playwright (Chromium). Bei Fehlern bleibt die alte stand.json erhalten.
import { chromium } from 'playwright';
import fs from 'node:fs';

const script = fs.readFileSync(new URL('./gw.js', import.meta.url), 'utf8');
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1280, height: 2000 }, locale: 'de-DE', timezoneId: 'Europe/Berlin' });

let resolveResult;
const result = new Promise(r => (resolveResult = r));
await page.exposeFunction('__gwProgress', s => console.log('…', s));
await page.exposeFunction('__gwResult', s => resolveResult(s));
await page.addInitScript(() => { window.GW = { progress: s => window.__gwProgress(s), result: s => window.__gwResult(s) }; });

await page.goto('https://bskv.sportwinner.de/', { waitUntil: 'networkidle', timeout: 60000 });
await page.waitForTimeout(1500);
await page.evaluate(script);

const json = await Promise.race([result, new Promise(r => setTimeout(() => r(null), 300000))]);
if (!json) {
  const nav = await page.evaluate(() => (document.querySelector('nav') || document.body).innerText.slice(0, 500)).catch(e => String(e));
  console.error('Zeitüberschreitung. Seite zeigt:', nav.replace(/\s+/g, ' '));
  await browser.close(); process.exit(1);
}
await browser.close();

const data = JSON.parse(json);
const leagues = data.leagues || [];
const teams = leagues.flatMap(l => (l.tabelle || []).filter(r => JSON.stringify(r).includes('Niederwinkling')));
console.log('Modus', data.mode, '| Ligen', leagues.length, '| eigene Teams', teams.length, '| Fehler', data.error || '-');
leagues.forEach(l => console.log(' ', l.name, 'Tabelle', (l.tabelle || []).length, 'Spielplan', (l.spielplan || []).length, 'Bahnen', (l.bahnen || []).length));
if (!data.ok || teams.length === 0) { console.error('Debug:', data.debug || '-'); console.error('Keine brauchbaren Daten – stand.json bleibt unverändert'); process.exit(1); }

// fehlende Teile aus dem alten Stand übernehmen, damit nichts verloren geht
const old = JSON.parse(fs.readFileSync('stand.json', 'utf8'));
for (const l of leagues) {
  const o = (old.leagues || []).find(x => x.name === l.name);
  if (!o) continue;
  for (const k of ['spielplan', 'bahnen']) if (!(l[k] || []).length && (o[k] || []).length) l[k] = o[k];
}
if (!((data.club || {}).schnitt || []).length && old.club) data.club = old.club;
data.stand = new Date().toISOString();
fs.writeFileSync('stand.json', JSON.stringify(data));
console.log('stand.json aktualisiert');
