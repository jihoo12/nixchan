// Exercise the 3D path's layout and travel without starting a renderer.
import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import { test } from 'node:test';
import * as THREE from 'three';

const hooks = registerHooks({
	resolve(specifier, ctx, next) {
		if (specifier === './lib/base') return { url: 'data:text/javascript,export const to=(path)=>"/nixchan"+path;', shortCircuit: true };
		if (specifier.startsWith('.') && !/\.[a-z]+$/.test(specifier)) return next(specifier + '.ts', ctx);
		return next(specifier, ctx);
	},
});
const { frameStation } = await import('../src/lib/experimental/framing.ts');
const { islandMiniature } = await import('../src/lib/experimental/miniature.ts');
const { readFeed } = await import('../src/lib/experimental/feed.ts');
const { planIsland } = await import('../src/lib/island/layout.ts');
const { discoveries, place } = await import('../src/lib/island/places.ts');
const { withOptions } = await import('../src/lib/travel.ts');
const { enterWorld } = await import('../src/lib/island/arrival.ts');
const { setTime } = await import('../src/lib/clock.ts');
const { controlKey } = await import('../src/lib/nixkit/controls.ts');
hooks.deregister();

test('the studio and Island read movement and interaction keys through a Korean input method', () => {
	assert.equal(controlKey({ key: 'ㅈ', code: 'KeyW' }), 'w');
	assert.equal(controlKey({ key: 'ㄸ', code: 'KeyE' }), 'e');
	assert.equal(controlKey({ key: 'Process', code: 'KeyH' }), 'h');
	assert.equal(controlKey({ key: 'A', code: 'KeyQ' }), 'a');
	assert.equal(controlKey({ key: 'ArrowUp', code: 'ArrowUp' }), 'arrowup');
});

test('travel preserves explicit settings through the studio, porch and rift, dropping old arrivals', () => {
	const settings = '?from=island&lang=ko&webgl&quality=low&nix-hour=10&other=123';
	assert.equal(withOptions('/nixchan/island/?from=home', settings),
		'/nixchan/island/?from=home&lang=ko&webgl=&nix-hour=10&quality=low');
	assert.equal(withOptions('/nixchan/monochrome/', settings), '/nixchan/monochrome/?lang=ko&webgl=&nix-hour=10&quality=low');
	assert.equal(withOptions('/nixchan/?lang=en#journal', settings), '/nixchan/?lang=en&webgl=&nix-hour=10&quality=low#journal');
	assert.equal(withOptions('/nixchan/home/', '?lang=x&quality=wrong&from=island'), '/nixchan/home/');
	assert.equal(withOptions('/nixchan/ko/', ''), '/nixchan/ko/');
});

test('the sky gate uses the same place identities as the Island and ignores damaged or stale saves', () => {
	const ids = [...planIsland().places.map((p) => p.id), 'house', 'forge'];
	assert.equal(new Set(ids).size, 15);
	for (const id of ids) {
		const en = place(id, 'en');
		const ko = place(id, 'ko');
		assert.equal(en.id, ko.id);
		assert.match(ko.name, /[가-힣]/);
		assert.ok(en.name);
	}
	assert.equal(discoveries(ids, 'ko'), '섬에서 찾은 장소 15 / 15곳');
	assert.equal(discoveries(['pier', 'pier', {}, 'forge', 'obsolete'], 'en'), '2 of 15 places discovered');
	for (const save of [null, 'pier', {}, [], ['unrecognised']]) assert.equal(discoveries(save, 'ko'), '');
});

test('each shelf falls back independently; the feed can replace only valid links and labels', () => {
	const fallback = { projects: [{}], posts: [{}], comics: [{}] };
	assert.equal(readFeed(null, fallback), fallback);
	const partial = readFeed({
		island: 'other', art: null,
		projects: [null, { title: 'new', href: 'https://github.com/jihoo12/nixchan', commits: -1 }],
		posts: ['bad', { title: 'bad', href: '/other/' }],
		comics: [{ title: 'ok', href: '/comics/path/', image: '//other.test/file.png' }],
	}, fallback);
	assert.deepEqual(Object.keys(partial).sort(), ['comics', 'posts', 'projects']);
	assert.equal(partial.posts, fallback.posts);
	assert.equal(partial.comics, fallback.comics);
	assert.deepEqual(partial.projects, [{ title: 'new', href: 'https://github.com/jihoo12/nixchan', tagline: '', language: '', commits: 0 }]);
	const post = { title: '  On the path   ', href: '/blog/path/', description: 'notes', date: '2026.11.17' };
	const comic = { title: 'The pier', href: '/comics/pier/', image: '/_astro/the-pier.webp' };
	const full = readFeed({ posts: Array(5).fill(post), comics: [comic] }, fallback);
	assert.equal(full.posts.length, 3);
	assert.equal(full.posts[0].title, 'On the path');
	assert.deepEqual(full.comics, [comic]);
	assert.equal(full.projects, fallback.projects);
});

test('the lighthouse sits on the shelf as a single coloured model with a separate night light', () => {
	const miniature = islandMiniature();
	const { model, group } = miniature;
	assert.equal(group.children.length, 3);
	const { position, color, normal } = model.geometry.attributes;
	assert.equal(position.count, color.count);
	assert.equal(position.count, normal.count);
	for (const data of [color, normal, position]) assert.ok(data.array.every(Number.isFinite));
	const bounds = new THREE.Box3().setFromObject(model);
	assert.ok(Math.abs(bounds.min.y) < .001);
	assert.ok(bounds.max.y > 4 && bounds.max.y < 5);
	assert.ok(bounds.min.x >= -2.65 && bounds.max.x <= 2.65);
	assert.ok(bounds.min.z >= -2.65 && bounds.max.z <= 2.65);
	const beam = group.children.find((mesh) => mesh.material.transparent);
	miniature.theme(false);
	assert.equal(beam.visible, false);
	miniature.theme(true);
	assert.equal(beam.visible, true);
	miniature.tick(0);
	const start = beam.rotation.y;
	miniature.tick(1);
	assert.ok(beam.rotation.y !== start);
});

test('station framing projects the display clear of the text and tools in both orientations', () => {
	for (const frame of [
		{ width: 1440, height: 900, beside: true, cardRight: 488, cardTop: 300, bottom: 830, top: 60 },
		{ width: 1280, height: 720, beside: false, cardRight: 840, cardTop: 450, bottom: 650, top: 60 },
		{ width: 390, height: 844, beside: false, cardRight: 374, cardTop: 395, bottom: 740, top: 96 },
		{ width: 320, height: 568, beside: false, cardRight: 306, cardTop: 194, bottom: 500, top: 60 },
		{ width: 812, height: 375, beside: true, cardRight: 379, cardTop: 100, bottom: 310, top: 52 },
	]) {
		const { width: w, height: h, beside } = frame;
		const camera = new THREE.PerspectiveCamera(38, w / h, 0.1, 200);
		for (const [width, height] of [[16, 9], [8, 10], [4.5, 8], [9, 8]]) {
			const { distance, shiftX, shiftY } = frameStation(frame, { width, height }, camera.fov);
			camera.position.set(0, 0, distance);
			camera.setViewOffset(w, h, shiftX * w, shiftY * h, w, h);
			camera.updateMatrixWorld();
			for (const sign of [1, -1]) {
				const point = new THREE.Vector3(width / 2 * sign, height / 2 * sign, 0).project(camera);
				const x = (1 + point.x) * w / 2;
				const y = (1 - point.y) * h / 2;
				assert.ok(point.z > -1 && point.z < 1);
				assert.ok(x >= (beside ? frame.cardRight : 0) && x <= w);
				assert.ok(y > frame.top && y < (beside ? frame.bottom : frame.cardTop));
			}
		}
	}
});

test('the loading screen offers a working way back and reports GPU and model failures separately', async (t) => {
	const previous = { document: globalThis.document, location: globalThis.location, addEventListener: globalThis.addEventListener };
	t.after(() => Object.assign(globalThis, previous));
	t.mock.method(console, 'warn', () => {});
	let retries = 0;
	globalThis.addEventListener = () => {};
	globalThis.location = { search: '?lang=en&quality=low&from=home', reload: () => { retries++; } };
	for (const mode of ['ready', 'gpu', 'model']) {
		const note = { hidden: true };
		const retry = Object.assign(new EventTarget(), { hidden: true });
		const screen = {
			hidden: false,
			querySelector: (q) => q === '[data-retry]' ? retry : note,
		};
		const exit = { hasAttribute: () => true };
		const porch = { hasAttribute: () => false, getAttribute: () => '/nixchan/island/?from=home' };
		globalThis.document = {
			querySelector: (q) => q === '[data-loading]' ? screen : null,
			querySelectorAll: (q) => q.includes('data-return') ? [exit, porch] : [],
		};
		await enterWorld(async () => {
			assert.equal(note.hidden, false);
			assert.equal(exit.href, '/nixchan/?lang=en&quality=low');
			assert.equal(porch.href, '/nixchan/island/?from=home&lang=en&quality=low');
			if (mode === 'model') throw Error('failed to load model');
			return mode === 'ready';
		});
		assert.equal(screen.hidden, mode === 'ready');
		assert.equal(retry.hidden, mode === 'ready');
		if (mode === 'gpu') assert.match(note.textContent, /WebGPU/);
		if (mode === 'model') assert.match(note.textContent, /load/);
		retry.dispatchEvent(new Event('click'));
	}
	assert.equal(retries, 2);
});

test('a new clock or bed choice supersedes an old hour and survives travel with storage blocked', (t) => {
	const previous = { window: globalThis.window, document: globalThis.document, history: globalThis.history, location: globalThis.location };
	const original = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
	t.after(() => {
		Object.assign(globalThis, previous);
		if (original) Object.defineProperty(globalThis, 'localStorage', original);
		else delete globalThis.localStorage;
	});
	const store = new Map();
	Object.defineProperty(globalThis, 'localStorage', {
		configurable: true,
		value: { getItem: (key) => store.get(key), setItem: (key, value) => store.set(key, value) },
	});
	globalThis.window = new EventTarget();
	globalThis.document = { documentElement: { dataset: { time: 'night' } } };
	globalThis.location = new URL('https://jihoo12.github.io/nixchan/ko/?quality=low&nix-hour=20#nixchan');
	globalThis.history = { replaceState(_state, _title, next) { globalThis.location = next; } };
	let updates = 0;
	window.addEventListener('site-time', () => { updates++; });
	setTime('day');
	assert.equal(store.get('time'), 'day');
	assert.equal(location.searchParams.has('nix-hour'), false);
	assert.equal(location.hash, '#nixchan');
	Object.defineProperty(globalThis, 'localStorage', {
		configurable: true,
		get() { throw new Error('storage disabled'); },
	});
	setTime('night');
	assert.equal(document.documentElement.dataset.time, 'night');
	assert.equal(withOptions('/nixchan/island/?lang=ko'), '/nixchan/island/?lang=ko&nix-hour=21&quality=low');
	assert.equal(updates, 2);
});
