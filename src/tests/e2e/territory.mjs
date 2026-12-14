// End-to-end run of territory through the real UI and the real setup.sql (with PostGIS): the owner puts
// the countries in view into play and gives one to Red; Blue's unit stands in it alone; at push it changes
// hands, the map and both players' panels follow, and the report says so.
//   node tests/e2e/territory.mjs <screenshot dir>
import { launch, B } from './lib.mjs';
const { sql } = await import('./fake-supabase.mjs');
const OUT = process.argv[2] ?? '.';
const { browser, open, errors } = await launch();
const results = [];
const check = (name, ok, detail = '') => { results.push([ok ? 'PASS' : 'FAIL', name, detail]); console.log(ok ? 'PASS' : 'FAIL', name, detail); };
const wait = (p, ms = 700) => p.waitForTimeout(ms);
const shot = (p, n) => p.screenshot({ path: `${OUT}/${n}.png` });
let failed = false;
let blue = null;
const step = async (name, fn) => { if (failed) return; try { await fn(); } catch (e) { failed = true; check(name, false, String(e.message).split('\n').slice(0, 4).join(' ').slice(0, 400)); for (const [p, n] of [[ed, 'editor'], [blue, 'blue']]) await p?.screenshot({ path: `${OUT}/fail-${n}.png` }).catch(() => {}); } };

const ed = await open();
let C;
const at = (dx, dy) => [C.x + dx, C.y + dy];
const U = [-200, 60];
const dlg = () => ed.locator('.dialog');
let country = '';

await step('owner zooms in, places a unit, adds players', async () => {
  await ed.goto(B + '/'); await wait(ed, 1200);
  await ed.fill('input[type=email]', 'owner@example.com'); await ed.fill('input[type=password]', 'correct horse battery');
  await ed.getByRole('button', { name: 'Create account' }).click(); await wait(ed, 1200);
  const claim = ed.getByRole('button', { name: /claim/i });
  if (await claim.count()) await claim.first().click();
  await ed.waitForSelector('.topbar', { timeout: 15000 }); await wait(ed, 2500);
  for (let i = 0; i < 3; i++) { await ed.locator('.maplibregl-ctrl-zoom-in').first().click(); await wait(ed, 400); }
  await ed.getByRole('button', { name: /Set start view/ }).click(); await wait(ed, 800);
  const box = await ed.locator('.stage').boundingBox(); C = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
  await ed.keyboard.press('s'); await ed.mouse.click(...at(...U)); await wait(ed, 250);
  await ed.keyboard.press('Escape'); await ed.keyboard.press('Escape'); await wait(ed, 1500);
  await ed.getByRole('button', { name: 'Players', exact: true }).click(); await wait(ed);
  for (const [n, t] of [['Blue', 'Blue'], ['Red', 'Red']]) {
    await ed.getByPlaceholder('e.g. Alex').fill(n); await ed.getByPlaceholder('e.g. Blue').fill(t);
    await ed.locator('.dialog .btn.primary').first().click(); await wait(ed, 900);
  }
  await ed.keyboard.press('Escape'); await wait(ed, 300);
  await ed.mouse.click(...at(...U)); await wait(ed, 400);
  const sel = ed.locator('.right label', { hasText: 'Assigned to' }).locator('select');
  await sel.selectOption({ label: await sel.locator('option', { hasText: 'Blue' }).first().textContent() }); await wait(ed, 900);
  await ed.mouse.click(...at(300, -250)); await wait(ed, 300);
  check('unit assigned to Blue', (await sql(`select count(*)::int n from public.features f join public.players p on p.id = f.owner_player_id where p.name = 'Blue'`))[0].n === 1);
});

await step('Territory window: countries in view go into play; Red holds the one Blue stands in', async () => {
  await ed.getByRole('button', { name: 'Territory', exact: true }).click(); await wait(ed, 1500);
  await dlg().getByRole('button', { name: 'Add the countries in view' }).click(); await wait(ed, 8000);
  const n = (await sql('select count(*)::int n from public.territories'))[0].n;
  check('countries in play', n > 1, `${n} countries`);
  const hit = await sql(`select t.name from public.territories t, public.features f
    where extensions.st_covers(t.geom, extensions.st_setsrid(extensions.st_makepoint((f.geometry -> 'coordinates' ->> 0)::float8, (f.geometry -> 'coordinates' ->> 1)::float8), 4326))`);
  country = hit[0]?.name ?? '';
  check('the unit stands in a country in play', !!country, country);
  await dlg().getByLabel(`Holder of ${country}`).selectOption({ label: 'Red (Red)' }); await wait(ed, 1500);
  await dlg().getByLabel(`${country} is a spawn zone for its holder`).click(); await wait(ed, 1500);
  const t = (await sql(`select p.name, t.spawn from public.territories t join public.players p on p.id = t.holder_player_id where t.name = $1`, [country]))[0];
  check('holder and spawn zone saved', t?.name === 'Red' && t.spawn === true, JSON.stringify(t));
  await shot(ed, 't10-territory');
  await ed.keyboard.press('Escape'); await wait(ed, 400);
});

const tok = async (name) => (await sql(`select invite_token from public.players where name = $1`, [name]))[0].invite_token;
await step('Blue sees the countries; its unit stands in Red\'s country; the owner pushes', async () => {
  await ed.getByRole('button', { name: 'Turn', exact: true }).click(); await wait(ed);
  await ed.getByRole('button', { name: /Open turn 1/ }).click(); await wait(ed, 1200);
  blue = await open(1280, 800);
  await blue.goto(`${B}/play.html#${await tok('Blue')}`); await blue.waitForSelector('.ppanel', { timeout: 15000 }); await wait(blue, 2500);
  const p0 = await blue.locator('.ppanel').innerText();
  check('Blue\'s panel lists the territory, Blue holds none yet', /Territory/i.test(p0) && /You hold no country/.test(p0) && /Red 1/.test(p0), p0.replace(/\s+/g, ' ').slice(0, 300));
  await shot(blue, 't20-blue-before');
  await blue.getByRole('button', { name: /Ready \(no changes/ }).click(); await wait(blue, 1200);
  await ed.reload(); await ed.waitForSelector('.topbar'); await wait(ed, 2500);
  await ed.getByRole('button', { name: /^Turn/ }).click(); await wait(ed);
  await ed.getByRole('button', { name: 'Lock for review' }).click(); await wait(ed, 1200);
  await ed.getByRole('button', { name: 'Push turn' }).click(); await wait(ed, 3500);
  const t = (await sql(`select p.name from public.territories t join public.players p on p.id = t.holder_player_id where t.name = $1`, [country]))[0];
  check('the country changed hands to Blue', t?.name === 'Blue', JSON.stringify(t));
});

await step('Blue reads it in the report and the panel', async () => {
  await blue.reload(); await blue.waitForSelector('.ppanel', { timeout: 15000 }); await wait(blue, 2500);
  const p = await blue.locator('.ppanel').innerText();
  check('report: taken by Blue from Red', new RegExp(`${country}: taken by Blue from Red`).test(p), p.replace(/\s+/g, ' ').slice(-300));
  check('panel: Blue holds it, as a spawn zone', new RegExp(`You hold ${country} \\(spawn zone\\)`).test(p));
  await shot(blue, 't30-blue-after');
});

console.log(JSON.stringify({ failed: results.filter((r) => r[0] === 'FAIL').length, of: results.length, errors }, null, 1));
await browser.close();
process.exit(0);
