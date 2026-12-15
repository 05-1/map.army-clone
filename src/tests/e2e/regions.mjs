// End-to-end run of regions through the real UI and the real setup.sql (with PostGIS): the owner generates the
// states and provinces in view and gives Blue's unit's country to Red; Blue's unit stands in a Red region alone;
// the push preview shows the flip with its first-capture bonus, the owner changes the bonus, pushes; the region
// changes hands, the ledger and SP follow, and Blue's report says so.
//   node tests/e2e/regions.mjs <screenshot dir>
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
let region = '';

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

await step('Regions window: generate the regions in view; the unit\'s country goes to Red', async () => {
  await ed.getByRole('button', { name: 'Regions', exact: true }).click(); await wait(ed, 2500);
  await dlg().getByRole('button', { name: 'Generate regions for the countries in view' }).click();
  await ed.waitForFunction(() => /Countries \(\d+\)/.test(document.querySelector('.dialog')?.textContent ?? ''), null, { timeout: 120000 });
  await wait(ed, 1000);
  const n = (await sql('select count(*)::int n, count(distinct country_a3)::int c, count(*) filter (where capital)::int caps from public.regions'))[0];
  check('regions in play, each country with its capital', n.n > 20 && n.c > 1 && n.caps === n.c, JSON.stringify(n));
  const hit = await sql(`select r.name, c.name country from public.regions r join public.region_countries c on c.map_id = r.map_id and c.a3 = r.country_a3, public.features f
    where extensions.st_covers(r.geom, extensions.st_setsrid(extensions.st_makepoint((f.geometry -> 'coordinates' ->> 0)::float8, (f.geometry -> 'coordinates' ->> 1)::float8), 4326))`);
  region = hit[0]?.name ?? ''; country = hit[0]?.country ?? '';
  check('the unit stands in a region in play', !!region, `${region}, ${country}`);
  await dlg().locator('select[aria-label="Owner of ' + country + '"]').first().selectOption({ label: 'Red (Red)' }); await wait(ed, 2500);
  const r = (await sql(`select p.name from public.regions r join public.players p on p.id = r.owner_player_id where r.name = $1`, [region]))[0];
  check('every region of that country now Red', r?.name === 'Red', JSON.stringify(r));
  await shot(ed, 'r10-regions');
  await ed.keyboard.press('Escape'); await wait(ed, 400);
});

const tok = async (name) => (await sql(`select invite_token from public.players where name = $1`, [name]))[0].invite_token;
await step('Blue sees the regions; the owner\'s push preview shows the flip and its bonus; override; push', async () => {
  await ed.getByRole('button', { name: 'Turn', exact: true }).click(); await wait(ed);
  await ed.getByRole('button', { name: /Open turn 1/ }).click(); await wait(ed, 1200);
  blue = await open(1280, 800);
  await blue.goto(`${B}/play.html#${await tok('Blue')}`); await blue.waitForSelector('.ppanel', { timeout: 15000 }); await wait(blue, 4000);
  const p0 = await blue.locator('.ppanel').innerText();
  check('Blue\'s panel: Blue holds no region yet', /hold 0 of \d+ regions/.test(p0), p0.replace(/\s+/g, ' ').slice(0, 300));
  check('legend lists Red', /Red/.test(await blue.locator('.regionlegend').innerText()));
  await shot(blue, 'r20-blue-before');
  await blue.getByRole('button', { name: /Ready \(no changes/ }).click(); await wait(blue, 1200);
  await ed.reload(); await ed.waitForSelector('.topbar'); await wait(ed, 2500);
  await ed.getByRole('button', { name: /^Turn/ }).click(); await wait(ed);
  await ed.getByRole('button', { name: 'Lock for review' }).click(); await wait(ed, 2500);
  const prev = ed.locator('section.capture');
  await prev.getByRole('button', { name: 'Refresh' }).click(); await wait(ed, 1500);
  const txt = await prev.innerText();
  check('preview: the region flips to Blue with the default bonus', new RegExp(region).test(txt) && /Blue \(by occupation\)/.test(txt), txt.replace(/\s+/g, ' ').slice(0, 300));
  const bonus = prev.getByLabel(`Bonus for ${region}`);
  check('default bonus 10', (await bonus.inputValue()) === '10');
  await bonus.fill('7'); await bonus.blur(); await wait(ed, 2000);
  await shot(ed, 'r30-preview');
  await ed.getByRole('button', { name: 'Push turn' }).click(); await wait(ed, 4000);
  const r = (await sql(`select p.name, r.ever_captured from public.regions r join public.players p on p.id = r.owner_player_id where r.name = $1`, [region]))[0];
  check('the region changed hands to Blue', r?.name === 'Blue' && r.ever_captured === true, JSON.stringify(r));
  const l = (await sql(`select l.spawn, p.spawn_points from public.points_ledger l join public.players p on p.id = l.player_id`))[0];
  check('ledger entry and SP: +7', l?.spawn === 7 && l.spawn_points === 7, JSON.stringify(l));
  const log = (await sql(`select payload -> 'capture_log' -> 'flips' f from public.snapshots order by turn_number desc limit 1`))[0];
  check('capture log stored with the snapshot', log?.f?.length === 1);
});

await step('Blue reads it in the report and the panel', async () => {
  await blue.reload(); await blue.waitForSelector('.ppanel', { timeout: 15000 }); await wait(blue, 3000);
  const p = await blue.locator('.ppanel').innerText();
  check('report: taken by Blue from Red with the bonus', new RegExp(`${region}: taken by Blue from Red · \\+7 SP first-capture bonus`).test(p), p.replace(/\s+/g, ' ').slice(-400));
  check('panel: Blue holds one region; bonus listed', /hold 1 of \d+ regions/.test(p) && /\+7 SP/.test(p));
  await shot(blue, 'r40-blue-after');
});

console.log(JSON.stringify({ failed: results.filter((r) => r[0] === 'FAIL').length, of: results.length, errors }, null, 1));
await browser.close();
process.exit(0);
