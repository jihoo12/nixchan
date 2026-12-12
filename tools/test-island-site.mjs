// Run after npm run build. Exercise the generated static Pages entry points, not a 3D browser.
import assert from 'node:assert/strict';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { test } from 'node:test';

const origin = 'https://jihoo12.github.io';
const base = '/nixchan';
const island = `${origin}${base}/island/`;
const dist = new URL('../dist/', import.meta.url);
const html = (path) => readFileSync(new URL(`${path}index.html`, dist), 'utf8');
const games = readdirSync(new URL('../src/games/', import.meta.url), { withFileTypes: true })
	.filter((entry) => entry.isDirectory() && !entry.name.startsWith('_')).map(({ name }) => name);

const studio = `${origin}${base}/`;
const korean = studio + 'ko/';
const worlds = ['', 'ko/', 'island/', 'home/', 'monochrome/'];

// Run just the generated inline navigation scripts, without a DOM or a graphics context.
function visit(path, query = '', { blockedStorage = false, saved } = {}) {
	const source = html(path);
	const root = { lang: source.match(/<html lang="(\w+)"/)[1], dataset: {}, classList: new Set(['no-3d']) };
	root.classList.remove = root.classList.delete;
	const url = new URL(path + query, studio);
	let destination;
	const storage = new Map(Object.entries(saved ?? {}));
	const context = {
		URL, URLSearchParams,
		document: { documentElement: root },
		location: { origin, href: url.href, search: url.search, replace: (next) => { destination = next.href; } },
		get localStorage() {
			if (blockedStorage) throw Error('storage disabled');
			return { getItem: (key) => storage.get(key) ?? null, setItem: (key, value) => storage.set(key, value) };
		},
	};
	for (const [, script] of source.matchAll(/<script>([\s\S]*?)<\/script>/g)) runInNewContext(script, context);
	return { destination, lang: storage.get('lang'), time: root.dataset.time };
}

function entry(path, search = '', options = {}) {
	const source = html(path);
	assert.doesNotMatch(source, /<canvas|type="module"|src="[^"]*\.js/);
	assert.match(source, /name="robots" content="noindex"/);
	const fallback = source.match(/http-equiv="refresh" content="0;url=([^"]+)"/)?.[1];
	assert.ok(fallback, path);
	assert.ok(source.includes(`href="${fallback}"`), path);
	assert.equal(visit(path).destination, origin + fallback, path);
	return visit(path, search, options).destination;
}

test('both languages open the 3D studio, with matching sections, fallback content and a direct Island link', () => {
	for (const [path, lang] of [['', 'en'], ['ko/', 'ko']]) {
		const source = html(path);
		assert.ok(source.includes(`<html lang="${lang}"`));
		assert.ok(source.includes(`rel="canonical" href="${studio}${path}"`));
		assert.ok(source.includes(`hreflang="en" href="${studio}"`));
		assert.ok(source.includes(`hreflang="ko" href="${korean}"`));
		assert.doesNotMatch(source, /noindex|http-equiv="refresh"/);
		assert.equal(visit(path).destination, undefined);
		const sections = [...source.matchAll(/<section[^>]* id="([^"]+)"[^>]* data-stop/g)].map((m) => m[1]);
		const steps = [...source.matchAll(/href="#([^"]+)" data-waypoint/g)].map((m) => m[1]);
		assert.deepEqual(sections, ['start', 'studio', 'projects', 'journal', 'comics', 'nixchan']);
		assert.deepEqual(steps, sections);
		const data = JSON.parse(source.match(/<script[^>]*data-scene[^>]*>([^<]*)<\/script>/)[1]);
		assert.equal(data.island, `${base}/island/?lang=${lang}`);
		assert.equal(source.split(`href="${data.island}" data-island`).length - 1, 2);
		for (const key of ['projects', 'posts', 'comics']) {
			assert.ok(data[key].length);
			assert.ok(source.includes(`href="${data[key][0].href}"`));
		}
		for (const asset of [data.art.thinking, data.art.portal, ...Object.values(data.art.nix), ...data.comics.map((c) => c.image)]) {
			assert.ok(asset.startsWith(base + '/_astro/'), asset);
			assert.ok(existsSync(new URL(asset.slice(base.length + 1), dist)), asset);
		}
	}
});

test('locale overrides keep the station and graphics options and work with blocked storage', () => {
	assert.equal(visit('ko/').lang, 'ko');
	assert.equal(visit('ko/', '?lang=en').lang, undefined);
	assert.equal(visit('', '?lang=ko&webgl&quality=low#journal', { blockedStorage: true }).destination,
		korean + '?lang=ko&webgl&quality=low#journal');
	assert.equal(visit('ko/', '?lang=en#nixchan').destination, studio + '?lang=en#nixchan');
	assert.equal(visit('ko/', '?lang=ko', { blockedStorage: true }).destination, undefined);
	assert.equal(visit('', '?nix-hour=20', { saved: { time: 'day' } }).time, 'night');
	assert.equal(visit('ko/', '?nix-hour=11', { blockedStorage: true }).time, 'day');
});

test('old profile and 3D bookmarks lead to their place on the path', () => {
	assert.equal(entry('about/'), studio + '#nixchan');
	assert.equal(entry('ko/about/'), korean + '#nixchan');
	assert.equal(entry('ko/about/', '?lang=en&webgl'), studio + '?lang=en&webgl=#nixchan');
	assert.equal(entry('experimental/', '', { saved: { lang: 'ko' } }), korean);
	assert.equal(entry('experimental/', '', { blockedStorage: true }), studio);
	assert.equal(entry('experimental/', '?from=island&lang=ko&webgl&nix-hour=20&quality=low'),
		korean + '?from=island&lang=ko&webgl=&nix-hour=20&quality=low');
});

test('legacy standalone routes and the Gallery have redirects only', () => {
	assert.ok(games.length > 0);
	for (const path of ['gallery/', 'skills/', ...games.map((id) => `play/${id}/`)]) {
		assert.equal(entry(path), island, path);
		assert.equal(entry(path, '?lang=ko'), `${island}?lang=ko`, path);
	}
	assert.equal(entry('gallery/', '?from=gallery&lang=ko&webgl&nix-hour=20'), island + '?lang=ko&webgl=&nix-hour=20');
	assert.equal(entry('skills/', '?lang=other&quality=invalid&next=https://example.org'), island);
	assert.equal(entry('skills/', '?quality=low'), island + '?quality=low');
});

test('only the studio and the Island are advertised; the two rooms remain reachable', () => {
	for (const path of worlds) {
		const source = html(path);
		assert.match(source, /<canvas/);
		assert.doesNotMatch(source, /href="\/nixchan\/(?:about|ko\/about|experimental|gallery|play|skills)\//);
		assert.doesNotMatch(source, /(?:href|src)="\/(?:island|home|monochrome|_astro)\//);
		for (const [, link] of source.matchAll(/(?:href|src)="(\/nixchan\/[^"]*)"/g)) {
			const file = new URL(link, origin).pathname.slice(base.length + 1);
			assert.ok(existsSync(new URL(!file || file.endsWith('/') ? file + 'index.html' : file, dist)), path + ' → ' + link);
		}
	}
	for (const path of ['island/', 'home/', 'monochrome/']) {
		assert.match(html(path), /data-loading-note/);
		assert.match(html(path), /data-retry/);
	}
	assert.match(html('island/'), /data-studio-home href="\/nixchan\/"/);
	for (const path of ['home/', 'monochrome/']) {
		assert.match(html(path), /name="robots" content="noindex"/);
		const back = path === 'home/' ? 'home' : 'rift';
		assert.ok(html(path).includes(`data-return href="/nixchan/island/?from=${back}"`));
	}
	const sitemap = readFileSync(new URL('sitemap-0.xml', dist), 'utf8');
	assert.deepEqual([...sitemap.matchAll(/<loc>([^<]*)<\/loc>/g)].map((m) => m[1]).sort(), [studio, island, korean].sort());
	const assets = readdirSync(new URL('_astro/', dist));
	assert.ok(assets.some((file) => /^nixchan-3d\..*\.glb$/.test(file)));
	assert.ok(assets.every((file) => !/\.vrm$/.test(file)), 'no standalone games’ VRM assets should ship');
	assert.ok(!readdirSync(dist).some((file) => file.startsWith('trailer')));
});

test('the built island has one keyboard and touch building palette for every construction item', () => {
	const islandHtml = html('island/');
	assert.equal((islandHtml.match(/data-build-toggle/g) ?? []).length, 1);
	assert.equal((islandHtml.match(/data-build-picker/g) ?? []).length, 1);
	assert.match(islandHtml, /data-build-active[^>]*hidden/);
	assert.match(islandHtml, /data-build-selection/);
	assert.equal((islandHtml.match(/data-build-done/g) ?? []).length, 1);
	assert.match(islandHtml, /data-build-close/);
	assert.match(islandHtml, /data-build-remove/);
	assert.match(islandHtml, /data-act hidden/);
	assert.doesNotMatch(islandHtml, /data-belts(?:-take|-done)?[ =>]|data-build-take/);
	for (const id of ['stone-block', 'belt', 'windmill', 'drill', 'sprinkler', 'ore-hopper'])
		assert.ok(islandHtml.includes(`data-build-item="${id}"`), id);
});

test('the built Island uses an accessible minimap and opts into the safe-area viewport locally', () => {
	assert.match(html('island/'), /content="width=device-width, initial-scale=1, viewport-fit=cover"/);
	assert.match(html('island/'), /<button[^>]+data-map-open[^>]*>\s*<canvas[^>]+data-map[^>]+aria-hidden="true"/);
	assert.doesNotMatch(html('about/'), /viewport-fit=cover/);
});
