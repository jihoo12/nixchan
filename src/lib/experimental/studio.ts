// Small, independent controls for the path. All links work before three.js finishes loading
// and stay usable without a renderer.
import { bindClock } from '../clock';
import { discoveries } from '../island/places';
import { loadJSON } from '../island/save';
import { writeText } from '../nixkit/save';
import { withOptions } from '../travel';
import { readFeed, type Feed, type StudioData } from './feed';

async function fillShelves(scene: StudioData) {
	// The feed lives above /nixchan/ on Pages, outside this project's dev server.
	if (import.meta.env.DEV) return;
	try {
		const response = await fetch('/home-scene.json', { signal: AbortSignal.timeout(1800) });
		if (!response.ok) return;
		const feed = readFeed(await response.json(), scene);
		for (const key of ['projects', 'posts', 'comics'] as const satisfies readonly (keyof Feed)[]) {
			if (feed[key] === scene[key]) continue;
			const list = document.querySelector(`[data-links="${key}"]`);
			list?.replaceChildren(...feed[key].map((item) => {
				const row = document.createElement('li');
				const link = document.createElement('a');
				link.textContent = item.title;
				link.href = item.href;
				if (key === 'projects') Object.assign(link, { target: '_blank', rel: 'noopener noreferrer' });
				row.append(link);
				return row;
			}));
		}
		Object.assign(scene, feed);
	} catch {
		// Keep the built-in recommendations when the main site's feed isn't available.
	}
}

export function openStudio() {
	const root = document.documentElement;
	const lang = root.lang === 'ko' ? 'ko' : 'en';
	const node = document.querySelector('[data-scene]');
	const scene: StudioData = JSON.parse(node!.textContent!);
	const url = new URL(location.href);
	if (url.searchParams.get('from') === 'island') {
		url.searchParams.delete('from');
		history.replaceState(history.state, '', url);
		if (!matchMedia('(prefers-reduced-motion: reduce)').matches) {
			document.querySelector('[data-warp]')?.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 1400, easing: 'ease-out' });
		}
	}

	bindClock();
	const island = scene.island;
	const islandLinks = document.querySelectorAll<HTMLAnchorElement>('[data-island]');

	const progress = document.querySelector<HTMLElement>('[data-discoveries]')!;
	const showDiscoveries = () => {
		progress.textContent = discoveries(loadJSON('places'), lang);
		progress.hidden = !progress.textContent;
	};
	showDiscoveries();
	addEventListener('pageshow', showDiscoveries);

	const language = document.querySelector<HTMLAnchorElement>('[data-language]')!;
	const destination = new URL(language.href);
	if (url.searchParams.has('lang')) destination.searchParams.set('lang', language.hreflang);
	language.addEventListener('click', () => writeText('lang', language.hreflang));

	const sections = [...document.querySelectorAll<HTMLElement>('[data-stop]')];
	const tabs = [...document.querySelectorAll<HTMLAnchorElement>('[data-waypoint]')];
	let position = 0;
	let current = -1;
	const updateLinks = () => {
		scene.island = withOptions(island);
		for (const link of islandLinks) link.href = scene.island;
		language.href = withOptions(destination.pathname + destination.search) + (current > 0 ? tabs[current].hash : '');
	};
	addEventListener('site-time', updateLinks);
	const update = () => {
		if (root.classList.contains('roam')) return;
		// Sample the DOM only on layout or scroll changes. The camera and the trail use the same position.
		const middle = scrollY + innerHeight / 2;
		const centers = sections.map((s) => s.offsetTop + s.offsetHeight / 2);
		position = 0;
		for (let i = 1; i < centers.length && middle > centers[i - 1]; i++) {
			position = i - 1 + Math.min(1, (middle - centers[i - 1]) / (centers[i] - centers[i - 1]));
		}
		const selected = Math.round(position);
		if (selected === current) return;
		tabs[current]?.removeAttribute('aria-current');
		current = selected;
		tabs[current].setAttribute('aria-current', 'location');
		updateLinks();
	};
	addEventListener('scroll', update, { passive: true });
	addEventListener('resize', update);
	addEventListener('pageshow', update);
	if (typeof ResizeObserver !== 'undefined') {
		const observer = new ResizeObserver(update);
		sections.forEach((section) => observer.observe(section));
	}
	update();

	// Fetch independent resources together. A slow font or feed never blocks the links.
	const fonts = Promise.all(['400 200px "Bagel Fat One"', '900 40px Nunito', '800 40px Nunito', '600 40px Nunito']
		.map((font) => document.fonts?.load(font))).catch(() => {});
	Promise.all([
		import('./scene'),
		fillShelves(scene),
		Promise.race([fonts, new Promise((resolve) => setTimeout(resolve, 1500))]),
	]).then(([{ start }]) => {
		update();
		return start(scene, () => position);
	}).catch((error) => {
		root.classList.add('no-3d');
		root.classList.remove('has-3d', 'roam');
		document.querySelector('[data-fallback]')?.removeAttribute('hidden');
		console.warn('The 3D studio could not open.', error);
	});
}
