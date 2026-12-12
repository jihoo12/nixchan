// Jihoo's 3D homepage: a winding path that leads into the screen as the page scrolls.
// Each stop is a little station by the side of the path, a freestanding wall with things standing on
// planks or hanging from strings like the 2D site. Stations further down the path fade into the haze.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { WebGPURenderer } from 'three/webgpu';
import { controlKey } from '../nixkit/controls';
import { createEngine } from '../nixkit/engine';
import { nodeLook } from '../nixkit/figure-nodes';
import { buildNixFigure, type NixClip, type NixJump } from './nix-figure';
import { buildPortal, PORTAL_FEET, PORTAL_HALF_WIDTH, PORTAL_RADIUS } from './portal';
import { loadText, saveText } from '../island/save';
import { playPrologue, resetPrologue } from './prologue';
import { worldQuality } from '../island/quality';
import { islandMiniature } from './miniature';
import { frameStation } from './framing';
import type { StudioData } from './feed';

/** Where the camera looks at each stop, and how much of the station it needs to fit. */
interface Stop {
	center: THREE.Vector3;
	width: number;
	height: number;
	/** Where Nixchan sits while this stop is in view. */
	perch: THREE.Vector3;
	/** Where the 3D figure sits instead, when the flat perch has no room for her depth. */
	perch3d?: THREE.Vector3;
	/** Sideways camera swing, so the depth shows. */
	swing: number;
}

interface Pickable {
	object: THREE.Object3D;
	label: string;
	href?: string;
	external?: boolean;
	onHover?: () => void;
	onClick?: () => void;
}

/** The back of each station, in its own frame; everything on it stands in front. */
const WALL_Z = -2;
const FLOOR_Y = -3.2;
/** How far down the path each station is from the last. */
const STOP_GAP = 22;
/** How far a station stands from the middle of the path, past its own half-width. */
const ROADSIDE = 2.6;
const LANGUAGE_COLORS: Record<string, string> = {
	Rust: '#d39a6a',
	C: '#8a9bb0',
	'C++': '#c27a9a',
	JavaScript: '#e0c264',
	TypeScript: '#6f93c4',
	Python: '#6f9a8e',
};

const DISPLAY = '"Bagel Fat One", "Noto Sans KR", sans-serif';
const SANS = 'Nunito, "Noto Sans KR", sans-serif';

// ---------- small helpers ----------

const css = (name: string) => getComputedStyle(document.documentElement).getPropertyValue(name).trim();
const color = (name: string) => new THREE.Color(css(name) || '#888');
const smooth = (t: number) => t * t * (3 - 2 * t);
const damp = (from: number, to: number, rate: number, dt: number) => THREE.MathUtils.lerp(from, to, 1 - Math.exp(-rate * dt));

function wrap(ctx: CanvasRenderingContext2D, text: string, maxWidth: number, maxLines: number): string[] {
	const words = text.split(/\s+/);
	const lines: string[] = [];
	let line = '';
	for (const word of words) {
		const next = line ? `${line} ${word}` : word;
		if (ctx.measureText(next).width > maxWidth && line) {
			lines.push(line);
			line = word;
			if (lines.length === maxLines) break;
		} else {
			line = next;
		}
	}
	if (lines.length < maxLines && line) lines.push(line);
	if (lines.length === maxLines && words.join(' ') !== lines.join(' ')) {
		let last = lines[maxLines - 1];
		while (ctx.measureText(`${last}…`).width > maxWidth && last.length) last = last.slice(0, -1);
		lines[maxLines - 1] = `${last.trimEnd()}…`;
	}
	return lines;
}

function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
	ctx.beginPath();
	ctx.roundRect(x, y, w, h, r);
}

/** A canvas texture that can be redrawn when day turns to night. */
function paintedTexture(width: number, height: number, paint: (ctx: CanvasRenderingContext2D) => void) {
	const canvas = document.createElement('canvas');
	canvas.width = width;
	canvas.height = height;
	const ctx = canvas.getContext('2d')!;
	const texture = new THREE.CanvasTexture(canvas);
	texture.colorSpace = THREE.SRGBColorSpace;
	texture.anisotropy = 4;
	const repaint = () => {
		ctx.clearRect(0, 0, width, height);
		paint(ctx);
		texture.needsUpdate = true;
	};
	repaint();
	return { texture, repaint };
}

function loadTexture(loader: THREE.TextureLoader, url: string) {
	const texture = loader.load(url);
	texture.colorSpace = THREE.SRGBColorSpace;
	texture.anisotropy = 4;
	return texture;
}

/** Crops a loaded texture to fill a square, like `object-fit: cover`. */
function coverSquare(texture: THREE.Texture) {
	const image = texture.image as HTMLImageElement | undefined;
	if (!image?.width) return;
	const aspect = image.width / image.height;
	if (aspect > 1) {
		texture.repeat.set(1 / aspect, 1);
		texture.offset.set((1 - 1 / aspect) / 2, 0);
	} else {
		texture.repeat.set(1, aspect);
		texture.offset.set(0, (1 - aspect) / 2);
	}
	texture.needsUpdate = true;
}

/** A damped spring, for things that swing or bounce. */
class Spring {
	value = 0;
	velocity = 0;
	constructor(
		private stiffness: number,
		private damping: number,
	) {}
	step(dt: number, target = 0) {
		const force = -this.stiffness * (this.value - target) - this.damping * this.velocity;
		this.velocity += force * dt;
		this.value += this.velocity * dt;
		return this.value;
	}
}

// ---------- the scene ----------

export async function start(data: StudioData, progress: () => number) {
	const canvas = document.querySelector<HTMLCanvasElement>('[data-stage]')!;
	const ko = document.documentElement.lang === 'ko';
	const quality = worldQuality();
	const engine = createEngine({
		canvas,
		renderer: (c) => new WebGPURenderer({ canvas: c, antialias: quality.antialias, forceWebGL: quality.forceWebGL }),
		camera: { fov: 38, near: 0.1, far: 200 },
		maxPixelRatio: quality.maxPixelRatio,
	});
	if (!engine || !(await engine.drawing)) throw new Error('WebGPU and WebGL 2 are unavailable.');

	const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;
	const { scene, camera } = engine;
	const loader = new THREE.TextureLoader();
	const repaints: (() => void)[] = [];
	const themed: (() => void)[] = [];
	const pickables: Pickable[] = [];
	const tickers: ((dt: number, time: number) => void)[] = [];
	const stops: Stop[] = [];
	/** Things that only make sense while Nixchan is the 3D figure. */
	const figureProps: THREE.Object3D[] = [];

	// Light
	const ambient = new THREE.AmbientLight('#ffffff', 1.4);
	const sun = new THREE.DirectionalLight('#ffffff', 1.6);
	sun.castShadow = true;
	const shadowSize = quality.antialias ? 2048 : 1024;
	sun.shadow.mapSize.set(shadowSize, shadowSize);
	sun.shadow.camera.left = -16;
	sun.shadow.camera.right = 16;
	sun.shadow.camera.top = 12;
	sun.shadow.camera.bottom = -12;
	sun.shadow.camera.near = 1;
	sun.shadow.camera.far = 60;
	sun.shadow.bias = -0.0005;
	sun.shadow.normalBias = 0.02;
	sun.shadow.radius = 6;
	const lantern = new THREE.PointLight('#ffd38a', 0, 14, 1.4);
	scene.add(ambient, sun, sun.target, lantern);

	// The ground, running off into the haze. Each station brings its own wall.
	const fog = new THREE.Fog('#ffffff', 30, 78);
	scene.fog = fog;
	const wallMat = new THREE.MeshLambertMaterial();
	const floorMat = new THREE.MeshLambertMaterial();
	const pathMat = new THREE.MeshLambertMaterial();
	const floor = new THREE.Mesh(new THREE.PlaneGeometry(160, STOP_GAP * 5 + 160), floorMat);
	floor.rotation.x = -Math.PI / 2;
	floor.position.set(0, FLOOR_Y, -STOP_GAP * 2.5);
	floor.receiveShadow = true;
	scene.add(floor);

	// Shared materials that follow the palette
	const plankMat = new THREE.MeshLambertMaterial();
	const surfaceMat = new THREE.MeshLambertMaterial();
	const stringMat = new THREE.MeshBasicMaterial();
	const starMat = new THREE.MeshBasicMaterial({ transparent: true });
	const paperWhite = new THREE.MeshLambertMaterial({ color: '#ffffff' });
	themed.push(() => {
		const night = document.documentElement.dataset.time === 'night';
		scene.background = color('--bg');
		fog.color = color('--bg');
		// A shade off the sky, so a station's wall reads as a thing standing in it.
		wallMat.color = color('--bg').lerp(color('--plank'), night ? 0.16 : 0.08);
		// By day a pale meadow with a paler path through it; by night the path glows faintly in the dark.
		floorMat.color = night ? color('--floor') : color('--bg').lerp(color('--plank'), 0.3);
		pathMat.color = night ? color('--floor').lerp(color('--surface'), 0.5) : color('--surface').lerp(color('--bg'), 0.35);
		plankMat.color = color('--plank');
		surfaceMat.color = color('--surface');
		stringMat.color = color(night ? '--faint' : '--muted');
		starMat.color = color('--star');
		paperWhite.color.set(night ? '#d9d8f0' : '#ffffff');
		ambient.color.set(night ? '#9a9ef0' : '#ffffff');
		ambient.intensity = night ? 1.3 : 1.75;
		sun.color.set(night ? '#b8c4ff' : '#fff6e8');
		sun.intensity = night ? 0.7 : 1.3;
		lantern.intensity = night ? 18 : 0;
	});

	// Each stop is built around its own origin in a group of its own, and placed by the path later.
	const stations: THREE.Group[] = [];
	let into = new THREE.Group();
	const station = () => {
		into = new THREE.Group();
		stations.push(into);
		scene.add(into);
		return into;
	};

	const plank = (width: number, depth: number, x: number, y: number, thickness = 0.36) => {
		const mesh = new THREE.Mesh(new RoundedBoxGeometry(width, thickness, depth, 2, 0.08), plankMat);
		mesh.position.set(x, y - thickness / 2, WALL_Z + depth / 2);
		mesh.castShadow = mesh.receiveShadow = true;
		into.add(mesh);
		return mesh;
	};

	const string = (from: THREE.Vector3, to: THREE.Vector3, parent: THREE.Object3D = into) => {
		const length = from.distanceTo(to);
		const mesh = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, length, 5), stringMat);
		mesh.position.copy(from).add(to).multiplyScalar(0.5);
		mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), to.clone().sub(from).normalize());
		parent.add(mesh);
		return mesh;
	};

	// ---------- stop 0: the wordmark ----------
	{
		station();
		const FONT_PX = 256;
		const HEIGHT = 4.2; // world units per font size
		const scale = HEIGHT / FONT_PX;
		const probe = document.createElement('canvas').getContext('2d')!;
		probe.font = `400 ${FONT_PX}px ${DISPLAY}`;
		const chars = ['j', 'i', 'h', 'o', 'o', '.'];
		const metrics = chars.map((c) => probe.measureText(c));
		const pad = 16;
		const ascent = Math.max(...metrics.map((m) => m.actualBoundingBoxAscent));
		const descent = Math.max(...metrics.map((m) => m.actualBoundingBoxDescent));
		const canvasH = Math.ceil(ascent + descent + pad * 2);
		const baseline = pad + ascent;
		const advances = metrics.map((m) => m.width);
		const gap = 0.12;
		const total = advances.reduce((a, b) => a + b * scale + gap, -gap);
		const shelfY = 0;
		plank(total + 3, 1.7, 0, shelfY, 0.5);

		const LAYERS = 12;
		const DEPTH = 0.5;
		const front = WALL_Z + 1.7 + 0.25;
		let x = -total / 2;
		const perch = new THREE.Vector3();
		chars.forEach((char, i) => {
			const m = metrics[i];
			const w = Math.ceil(m.width + pad * 2);
			const canvasEl = document.createElement('canvas');
			canvasEl.width = w;
			canvasEl.height = canvasH;
			const ctx = canvasEl.getContext('2d')!;
			ctx.font = probe.font;
			ctx.fillStyle = '#fff';
			ctx.fillText(char, pad, baseline);
			const map = new THREE.CanvasTexture(canvasEl);
			map.colorSpace = THREE.SRGBColorSpace;
			const geo = new THREE.PlaneGeometry(w * scale, canvasH * scale);
			const isDot = char === '.';
			const faceMat = new THREE.MeshLambertMaterial({ map, alphaTest: 0.5 });
			const sideMat = new THREE.MeshLambertMaterial({ map, alphaTest: 0.5 });
			themed.push(() => {
				faceMat.color = color(isDot ? '--star' : '--letter');
				sideMat.color = isDot ? color('--star').multiplyScalar(0.78) : color('--letter-side');
			});
			const letter = new THREE.Group();
			for (let l = 0; l < LAYERS; l++) {
				const layer = new THREE.Mesh(geo, l === LAYERS - 1 ? faceMat : sideMat);
				layer.position.z = -DEPTH + (l / (LAYERS - 1)) * DEPTH;
				layer.castShadow = l === 0 || l === LAYERS - 1;
				layer.receiveShadow = l === LAYERS - 1;
				letter.add(layer);
			}
			const cx = x + (w * scale) / 2 - pad * scale;
			// Plane centre sits so the baseline lands on the shelf.
			const cy = shelfY + (canvasH / 2 - baseline) * -scale;
			letter.position.set(cx, cy, front);
			into.add(letter);
			const top = shelfY + m.actualBoundingBoxAscent * scale;
			if (char === 'o') perch.set(cx + 0.1, top, front + 0.05);

			const bounce = new Spring(140, 9);
			let tilt = 0;
			tickers.push((dt) => {
				letter.position.y = cy + bounce.step(dt);
				tilt = damp(tilt, 0, 8, dt);
				letter.rotation.z = tilt;
			});
			pickables.push({
				object: letter,
				label: isDot ? (ko ? '낮과 밤 바꾸기' : 'Switch day and night') : '',
				onHover: () => {
					bounce.velocity += 3.2;
				},
				onClick: () => {
					bounce.velocity += 6;
					tilt = (Math.random() - 0.5) * 0.4;
					if (isDot) document.querySelector<HTMLButtonElement>('[data-clock]')?.click();
				},
			});
			x += advances[i] * scale + gap;
		});

		stops.push({ center: new THREE.Vector3(0, 1.6, WALL_Z + 1), width: total + 2, height: 9, perch, swing: -3 });
	}

	// ---------- stop 1: a print on the wall ----------
	{
		station();
		const cx = 0;
		const size = 5.4;
		const frame = new THREE.Group();
		const border = new THREE.Mesh(new RoundedBoxGeometry(size, size, 0.12, 2, 0.04), paperWhite);
		border.castShadow = true;
		const picture = new THREE.Mesh(new THREE.PlaneGeometry(size - 0.5, size - 0.5), new THREE.MeshLambertMaterial({ map: loadTexture(loader, data.art.thinking) }));
		picture.position.z = 0.065;
		const tape = new THREE.Mesh(new THREE.PlaneGeometry(1.5, 0.42), starMat);
		starMat.opacity = 0.8;
		tape.position.set(0, size / 2, 0.08);
		tape.rotation.z = -0.05;
		frame.add(border, picture, tape);
		frame.position.set(cx, 1.6, WALL_Z + 0.08);
		frame.rotation.z = 0.028;
		into.add(frame);
		const wobble = new Spring(30, 3);
		tickers.push((dt) => {
			frame.rotation.z = 0.028 + wobble.step(dt);
		});
		pickables.push({ object: frame, label: ko ? '지후 소개' : 'About me', href: data.about, onHover: () => (wobble.velocity += 0.25) });

		// The frame's top edge is too thin for the 3D figure, so she gets a little shelf above it.
		const shelfY = 1.6 + size / 2 + 0.4;
		figureProps.push(plank(2.6, 1.05, cx + 1.3, shelfY, 0.28));
		stops.push({
			center: new THREE.Vector3(cx, 2.1, WALL_Z),
			width: 8,
			height: 10,
			perch: new THREE.Vector3(cx + 1.3, 1.6 + size / 2 + 0.03, WALL_Z + 0.3),
			perch3d: new THREE.Vector3(cx + 1.3, shelfY, WALL_Z + 1.05),
			swing: 2.5,
		});
	}

	// ---------- stop 2: project towers ----------
	{
		station();
		const cx = 0;
		const projects = [...data.projects].sort((a, b) => a.commits - b.commits);
		const roots = projects.map((p) => Math.sqrt(p.commits));
		const low = Math.min(...roots);
		const span = Math.max(...roots) - low;
		const W = 3.3;
		const D = 1.5;
		const GAP = 0.45;
		const BASE_H = 3.4;
		const MAX_RISE = 3.2;
		const groundY = -2.2;
		const rowW = projects.length * W + (projects.length - 1) * GAP;
		plank(rowW + 1.6, D + 0.9, cx, groundY, 0.45);
		let perch = new THREE.Vector3(cx, groundY + BASE_H, 0);
		projects.forEach((p, i) => {
			const rise = span > 0 ? ((roots[i] - low) / span) * MAX_RISE : 0;
			const h = BASE_H + rise;
			const tower = new THREE.Group();
			const body = new THREE.Mesh(new RoundedBoxGeometry(W, h, D, 3, 0.16), surfaceMat);
			body.position.y = h / 2;
			body.castShadow = body.receiveShadow = true;
			const LABEL_H = 3.0;
			const { texture, repaint } = paintedTexture(640, Math.round((640 * LABEL_H) / W), (ctx) => {
				const cw = ctx.canvas.width;
				const pad = 44;
				let y = 70;
				ctx.textBaseline = 'alphabetic';
				if (p.language) {
					ctx.fillStyle = LANGUAGE_COLORS[p.language] ?? css('--faint');
					ctx.beginPath();
					ctx.arc(pad + 10, y - 12, 11, 0, Math.PI * 2);
					ctx.fill();
					ctx.fillStyle = css('--muted');
					ctx.font = `800 30px ${SANS}`;
					ctx.fillText(p.language, pad + 32, y);
				}
				// The badge sits right after the language, leaving the right corner for Nixchan.
				if (p.commits > 0) {
					ctx.font = `800 30px ${SANS}`;
					const left = p.language ? pad + 32 + ctx.measureText(p.language).width + 22 : pad;
					ctx.font = `800 26px ${SANS}`;
					const label = ko ? `30일간 커밋 ${p.commits}개` : `${p.commits} commits · 30d`;
					const lw = ctx.measureText(label).width + 28;
					ctx.fillStyle = css('--accent-soft');
					roundRect(ctx, left, y - 34, lw, 46, 23);
					ctx.fill();
					ctx.fillStyle = css('--accent');
					ctx.fillText(label, left + 14, y);
				}
				y += 92;
				ctx.fillStyle = css('--ink');
				ctx.font = `400 62px ${DISPLAY}`;
				for (const line of wrap(ctx, p.title, cw - pad * 2, 2)) {
					ctx.fillText(line, pad, y, cw - pad * 2);
					y += 70;
				}
				y += 6;
				ctx.fillStyle = css('--muted');
				ctx.font = `600 31px ${SANS}`;
				for (const line of wrap(ctx, p.tagline, cw - pad * 2, 6)) {
					ctx.fillText(line, pad, y, cw - pad * 2);
					y += 42;
				}
			});
			repaints.push(repaint);
			const label = new THREE.Mesh(new THREE.PlaneGeometry(W - 0.1, LABEL_H), new THREE.MeshBasicMaterial({ map: texture, transparent: true }));
			label.position.set(0, h - LABEL_H / 2 - 0.12, D / 2 + 0.005);
			tower.add(body, label);
			const x = cx - rowW / 2 + W / 2 + i * (W + GAP);
			const z = WALL_Z + 0.45 + D / 2;
			tower.position.set(x, groundY, z);
			into.add(tower);
			if (i === projects.length - 1) perch = new THREE.Vector3(x + 0.5, groundY + h, z + D / 2 + 0.05);
			let hovered = 0;
			let lift = 0;
			tickers.push((dt) => {
				hovered = Math.max(0, hovered - dt);
				lift = damp(lift, hovered > 0 ? 0.28 : 0, 10, dt);
				tower.position.y = groundY + lift;
			});
			pickables.push({ object: tower, label: `${p.title} · GitHub ↗`, href: p.href, external: true, onHover: () => (hovered = 0.12) });
		});

		// Include her hat above the tallest tower. Equal counts (including one local project)
		// produce a much shorter row.
		const tallest = perch.y - groundY;
		stops.push({
			center: new THREE.Vector3(cx, groundY + tallest / 2 + 1, WALL_Z + 1),
			width: rowW + 1.5, height: tallest + 3.5, perch, swing: -3,
		});
	}

	// ---------- stop 3: notes hung from a plank ----------
	{
		station();
		const cx = 0;
		const SW = 3.5;
		const SH = 4.1;
		const GAP = 0.6;
		const plankY = 4.4;
		const drops = [0.55, 1.6, 0.95];
		const posts = data.posts;
		const rowW = posts.length * SW + (posts.length - 1) * GAP;
		plank(rowW + 1.4, 1.2, cx, plankY + 0.36, 0.36);
		posts.forEach((post, i) => {
			const drop = drops[i % drops.length];
			const x = cx - rowW / 2 + SW / 2 + i * (SW + GAP);
			const pivot = new THREE.Group();
			pivot.position.set(x, plankY, WALL_Z + 0.75);
			const { texture, repaint } = paintedTexture(600, Math.round((600 * SH) / SW), (ctx) => {
				const cw = ctx.canvas.width;
				const ch = ctx.canvas.height;
				const pad = 40;
				ctx.fillStyle = css('--surface');
				roundRect(ctx, 0, 0, cw, ch, 18);
				ctx.fill();
				let y = 66;
				ctx.fillStyle = css('--accent');
				ctx.font = `800 26px ${SANS}`;
				ctx.fillText(post.date, pad, y);
				y += 64;
				ctx.fillStyle = css('--ink');
				ctx.font = `900 44px ${SANS}`;
				for (const line of wrap(ctx, post.title, cw - pad * 2, 3)) {
					ctx.fillText(line, pad, y, cw - pad * 2);
					y += 52;
				}
				y += 14;
				ctx.fillStyle = css('--muted');
				ctx.font = `600 29px ${SANS}`;
				for (const line of wrap(ctx, post.description, cw - pad * 2, 7)) {
					ctx.fillText(line, pad, y, cw - pad * 2);
					y += 41;
				}
			});
			repaints.push(repaint);
			const sheet = new THREE.Mesh(new THREE.PlaneGeometry(SW, SH), new THREE.MeshLambertMaterial({ map: texture, alphaTest: 0.5, side: THREE.DoubleSide }));
			sheet.position.y = -drop - SH / 2;
			sheet.castShadow = true;
			pivot.add(sheet);
			for (const side of [-1, 1]) {
				string(new THREE.Vector3(side * SW * 0.32, 0, 0), new THREE.Vector3(side * SW * 0.32, -drop - 0.05, 0), pivot);
			}
			into.add(pivot);
			const swing = new Spring(9, 1.3);
			const sway = new Spring(6, 1.6);
			const phase = i * 1.7;
			tickers.push((dt, time) => {
				const wind = reduceMotion ? 0 : Math.sin(time * 0.7 + phase) * 0.012;
				pivot.rotation.z = swing.step(dt) + wind;
				pivot.rotation.x = sway.step(dt) + wind * 0.8;
			});
			pickables.push({
				object: sheet,
				label: post.title,
				href: post.href,
				onHover: () => {
					swing.velocity += 0.35;
					sway.velocity -= 0.25;
				},
			});
		});

		stops.push({
			center: new THREE.Vector3(cx, plankY - 1.85, WALL_Z + 1),
			width: rowW + 1.4, height: 9.6,
			perch: new THREE.Vector3(cx + rowW / 2 - 0.5, plankY + 0.36, WALL_Z + 1.25), swing: 3,
		});
	}

	// ---------- stop 4: comics on nails ----------
	{
		station();
		const cx = 0;
		const S = 3.6;
		const GAP = 0.9;
		const nailY = 4.3;
		const comics = data.comics;
		const rowW = comics.length * S + (comics.length - 1) * GAP;
		const tilts = [-0.035, 0.025, -0.015];
		const hangs = [1.1, 0.7, 1.4];
		comics.forEach((comic, i) => {
			const x = cx - rowW / 2 + S / 2 + i * (S + GAP);
			const nail = new THREE.Mesh(new THREE.SphereGeometry(0.09, 10, 8), plankMat);
			nail.position.set(x, nailY, WALL_Z + 0.06);
			into.add(nail);
			const pivot = new THREE.Group();
			pivot.position.set(x, nailY, WALL_Z + 0.12);
			const frame = new THREE.Group();
			const border = new THREE.Mesh(new RoundedBoxGeometry(S, S, 0.14, 2, 0.05), paperWhite);
			border.castShadow = true;
			const texture = loader.load(comic.image, coverSquare);
			texture.colorSpace = THREE.SRGBColorSpace;
			const picture = new THREE.Mesh(new THREE.PlaneGeometry(S - 0.4, S - 0.4), new THREE.MeshLambertMaterial({ map: texture }));
			picture.position.z = 0.075;
			frame.add(border, picture);
			frame.position.y = -hangs[i % hangs.length] - S / 2;
			pivot.add(frame);
			const top = -hangs[i % hangs.length];
			for (const side of [-1, 1]) string(new THREE.Vector3(0, 0, 0), new THREE.Vector3(side * S * 0.38, top, 0), pivot);
			pivot.rotation.z = tilts[i % tilts.length];
			into.add(pivot);
			const swing = new Spring(14, 2);
			tickers.push((dt) => {
				pivot.rotation.z = tilts[i % tilts.length] + swing.step(dt);
			});
			pickables.push({ object: frame, label: comic.title, href: comic.href, onHover: () => (swing.velocity += 0.3) });
		});
		// She waits on a little shelf below the comics.
		const shelfY = -2;
		plank(rowW * 0.6, 1.1, cx, shelfY, 0.32);

		stops.push({ center: new THREE.Vector3(cx, 0.6, WALL_Z + 1), width: Math.max(rowW, 4) + 1, height: 9, perch: new THREE.Vector3(cx - 0.4, shelfY, WALL_Z + 1.15), swing: -2.5 });
	}

	// ---------- stop 5: her island in miniature, just before the real gate ----------
	{
		station();
		const shelfY = -1.35;
		plank(8.4, 5.5, 0, shelfY);
		const island = islandMiniature();
		island.group.position.set(-1, shelfY, WALL_Z + 2.65);
		into.add(island.group);
		themed.push(() => island.theme(document.documentElement.dataset.time === 'night'));
		tickers.push((_dt, time) => island.tick(reduceMotion ? 0 : time));
		pickables.push({
			object: island.model,
			label: ko ? '닉스쨩의 섬으로 가기' : 'Play Nixchan’s Island',
			get href() { return data.island; },
		});
		stops.push({
			center: new THREE.Vector3(0, .6, WALL_Z + 2.65), width: 9, height: 8,
			perch: new THREE.Vector3(2.55, shelfY, WALL_Z + 5.55), swing: 2,
		});
	}

	// ---------- the path, and the stations along it ----------
	// The path wanders gently into the screen. Stations stand on alternate sides of it, the first one
	// at its head, and the camera walks down it from one to the next.
	const pathX = (z: number) => 1.4 * Math.sin(z * 0.11);
	const sides = stops.map((_, i) => (i === 0 ? 0 : i % 2 ? 1 : -1));
	/** The stations' walls, which the camera keeps to its own side of while you walk about. */
	const walls: THREE.Mesh[] = [];
	/** Where on the path Nixchan stands to hop up to each stop's perch. */
	const anchors: THREE.Vector3[] = [];
	stops.forEach((stop, i) => {
		const group = stations[i];
		const side = sides[i];
		const z = -i * STOP_GAP;
		const origin = new THREE.Vector3(side === 0 ? 0 : pathX(z) + side * (stop.width / 2 + ROADSIDE), 0, z);
		group.position.copy(origin);
		// A freestanding wall behind each station, standing on the ground. The wordmark has a plinth
		// under its plank instead, so its letters stand against the sky at the head of the path.
		const top = i === 0 ? -0.5 : stop.center.y + stop.height / 2 - 1.2;
		const depth = i === 0 ? 1.5 : 0.4;
		const panel = new THREE.Mesh(new RoundedBoxGeometry(stop.width + 1.2, top - FLOOR_Y, depth, 3, 0.16), wallMat);
		walls.push(panel);
		panel.position.set(stop.center.x, (top + FLOOR_Y) / 2, i === 0 ? WALL_Z + 0.85 : WALL_Z - 0.2);
		panel.castShadow = panel.receiveShadow = true;
		group.add(panel);
		stop.center.add(origin);
		stop.perch.add(origin);
		stop.perch3d?.add(origin);
		// The camera stands out over the path, so the way on stays in view.
		if (side !== 0) stop.swing = -side * 3.2;
		anchors.push(
			side === 0
				? new THREE.Vector3(stop.perch.x, FLOOR_Y, z + 3.2)
				: new THREE.Vector3(pathX(z) + side * 0.9, FLOOR_Y, z + 1.6),
		);
	});

	const pathPoints: THREE.Vector3[] = [new THREE.Vector3(anchors[0].x, FLOOR_Y, anchors[0].z + 7)];
	const anchorIndex: number[] = [];
	anchors.forEach((anchor, i) => {
		anchorIndex.push(pathPoints.length);
		pathPoints.push(anchor);
		if (i === anchors.length - 1) return;
		// Round the far side of the wordmark, then back to the middle of the path between stations.
		if (i === 0) pathPoints.push(new THREE.Vector3(stops[0].width / 2 + 4, FLOOR_Y, -1));
		const zm = -(i + 0.5) * STOP_GAP;
		pathPoints.push(new THREE.Vector3(pathX(zm), FLOOR_Y, zm));
	});
	const lastZ = -(stops.length - 1) * STOP_GAP;
	pathPoints.push(new THREE.Vector3(pathX(lastZ - 16), FLOOR_Y, lastZ - 16));
	const path = new THREE.CatmullRomCurve3(pathPoints, false, 'centripetal');
	const anchorT = anchorIndex.map((j) => j / (pathPoints.length - 1));
	/** The path's parameter at `s`, counted in stops: s = 2 is the anchor of stop 2. */
	const pathT = (s: number) => {
		const k = THREE.MathUtils.clamp(Math.floor(s), 0, anchorT.length - 2);
		return THREE.MathUtils.lerp(anchorT[k], anchorT[k + 1], THREE.MathUtils.clamp(s - k, 0, 1));
	};
	/** Where the lamp posts stand, for walking round them. */
	const posts: THREE.Vector3[] = [];
	/** The point on the path `s` stops along it. */
	const pathAt = (s: number, out = new THREE.Vector3()) => path.getPoint(pathT(s), out);
	/** How far it is along the path from each stop's anchor to the next. */
	const legLength = anchorT.slice(1).map((t1, k) => {
		let length = 0;
		const prev = path.getPoint(anchorT[k]);
		const next = new THREE.Vector3();
		for (let n = 1; n <= 60; n++) {
			path.getPoint(THREE.MathUtils.lerp(anchorT[k], t1, n / 60), next);
			length += next.distanceTo(prev);
			prev.copy(next);
		}
		return length;
	});

	// ---------- the sky gate, where the path ends ----------
	// Past the last station the path runs up to a stone arch with the sky swirling in it. Walk her
	// through it (or press E by it, or click it) and she's off to the island.
	const portal = buildPortal(data.art.portal, reduceMotion);
	const portalAt = new THREE.Vector3(pathX(lastZ - 13), FLOOR_Y, lastZ - 13);
	portal.group.position.copy(portalAt);
	scene.add(portal.group);
	themed.push(() => portal.theme(document.documentElement.dataset.time === 'night'));
	tickers.push((_dt, time) => portal.tick(time));

	// The path itself: a flat ribbon laid on the ground.
	{
		const N = 480;
		const PATH_W = 2.8;
		const positions: number[] = [];
		const index: number[] = [];
		const p = new THREE.Vector3();
		const tangent = new THREE.Vector3();
		const across = new THREE.Vector3();
		for (let n = 0; n <= N; n++) {
			const t = n / N;
			path.getPoint(t, p);
			path.getTangent(t, tangent);
			across.set(-tangent.z, 0, tangent.x).normalize().multiplyScalar(PATH_W / 2);
			// Rounded off at either end.
			const taper = Math.min(1, Math.sqrt(Math.min(t, 1 - t) * 60));
			positions.push(p.x - across.x * taper, FLOOR_Y + 0.02, p.z - across.z * taper, p.x + across.x * taper, FLOOR_Y + 0.02, p.z + across.z * taper);
			// Wound so the faces look up.
			if (n < N) index.push(n * 2, n * 2 + 1, n * 2 + 2, n * 2 + 1, n * 2 + 3, n * 2 + 2);
		}
		const geo = new THREE.BufferGeometry();
		geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
		geo.setIndex(index);
		geo.computeVertexNormals();
		const ribbon = new THREE.Mesh(geo, pathMat);
		ribbon.receiveShadow = true;
		scene.add(ribbon);

		// Little lamps along the way, lit at night; going past them is what makes the walk feel like one.
		const lampMat = new THREE.MeshBasicMaterial();
		const postGeo = new THREE.CylinderGeometry(0.05, 0.07, 1.5, 6);
		const bulbGeo = new THREE.SphereGeometry(0.17, 12, 8);
		const total = path.getLength();
		let flip = 1;
		posts.length = 0;
		for (let d = 4; d < total - 3; d += 6.5) {
			const t = d / total;
			path.getPointAt(t, p);
			path.getTangentAt(t, tangent);
			across.set(-tangent.z, 0, tangent.x).normalize();
			flip = -flip;
			const at = p.clone().addScaledVector(across, flip * 2.1);
			// Not in the way of a station, or of where she hops up to one.
			if (anchors.some((a) => a.distanceTo(at) < 3.6)) continue;
			if (stations.some((g, i) => Math.abs(at.z - g.position.z) < 3 && Math.abs(at.x - g.position.x) < stops[i].width / 2 + 1)) continue;
			if (Math.hypot(at.x - portalAt.x, at.z - portalAt.z) < PORTAL_RADIUS + 2.5) continue;
			posts.push(at.clone());
			const post = new THREE.Mesh(postGeo, plankMat);
			post.position.set(at.x, FLOOR_Y + 0.75, at.z);
			post.castShadow = true;
			const bulb = new THREE.Mesh(bulbGeo, lampMat);
			bulb.position.set(at.x, FLOOR_Y + 1.6, at.z);
			scene.add(post, bulb);
		}
		themed.push(() => {
			const night = document.documentElement.dataset.time === 'night';
			lampMat.color = night ? color('--star') : color('--surface');
		});
	}

	// ---------- walking about: what's in the way, and which station is close ----------
	// Each station's footprint on the ground; she walks round it, not through it.
	const footprints = stations.map((group) => {
		group.updateMatrixWorld(true);
		return new THREE.Box3().setFromObject(group);
	});
	const BODY_R = 0.45;
	/** Push `p` out of the box x0…x1, z0…z1 (grown by her girth), by the shortest way. */
	const pushOut = (p: THREE.Vector3, x0: number, x1: number, z0: number, z1: number) => {
		const dx0 = p.x - (x0 - BODY_R);
		const dx1 = x1 + BODY_R - p.x;
		const dz0 = p.z - (z0 - BODY_R);
		const dz1 = z1 + BODY_R - p.z;
		if (dx0 <= 0 || dx1 <= 0 || dz0 <= 0 || dz1 <= 0) return;
		const least = Math.min(dx0, dx1, dz0, dz1);
		if (least === dx0) p.x -= dx0;
		else if (least === dx1) p.x += dx1;
		else if (least === dz0) p.z -= dz0;
		else p.z += dz1;
	};
	const collide = (p: THREE.Vector3) => {
		for (const box of footprints) pushOut(p, box.min.x, box.max.x, box.min.z, box.max.z);
		// The feet of the arch; she goes through the opening between them.
		for (const [x0, x1, z0, z1] of PORTAL_FEET) pushOut(p, portalAt.x + x0, portalAt.x + x1, portalAt.z + z0, portalAt.z + z1);
		for (const post of posts) {
			const dx = p.x - post.x;
			const dz = p.z - post.z;
			const d = Math.hypot(dx, dz);
			const min = BODY_R + 0.12;
			if (d < min && d > 1e-5) {
				p.x = post.x + (dx / d) * min;
				p.z = post.z + (dz / d) * min;
			}
		}
		// The edge of the world: the meadow goes on, but she stays near the path.
		p.x = THREE.MathUtils.clamp(p.x, -40, 40);
		p.z = THREE.MathUtils.clamp(p.z, lastZ - 22, 14);
	};
	/** The station whose footprint is within `reach` of `p`, nearest first, or -1. */
	const stationNear = (p: THREE.Vector3, reach = 3.5) => {
		let best = -1;
		let bestD = reach;
		footprints.forEach((box, i) => {
			const dx = Math.max(box.min.x - p.x, 0, p.x - box.max.x);
			const dz = Math.max(box.min.z - p.z, 0, p.z - box.max.z);
			// Standing where she'd hop up from counts as being by it too.
			const d = Math.min(Math.hypot(dx, dz), Math.hypot(p.x - anchors[i].x, p.z - anchors[i].z));
			if (d < bestD || (reach === Infinity && best < 0)) {
				best = i;
				bestD = d;
			}
		});
		return best;
	};

	// ---------- stars, out at night ----------
	// Pinned to the sky: the dome travels with the camera, so they never come any closer.
	const sky = new THREE.Group();
	{
		const rand = (() => {
			let s = 12;
			return () => ((s = (s * 16807) % 2147483647) / 2147483647);
		})();
		const dotMat = new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, fog: false, depthWrite: false });
		const sparkMat = new THREE.MeshBasicMaterial({ transparent: true, fog: false, depthWrite: false });
		const dots = new THREE.InstancedMesh(new THREE.CircleGeometry(0.16, 8), dotMat, 360);
		const star = new THREE.Shape();
		star.moveTo(0, 1);
		star.quadraticCurveTo(0, 0, 1, 0);
		star.quadraticCurveTo(0, 0, 0, -1);
		star.quadraticCurveTo(0, 0, -1, 0);
		star.quadraticCurveTo(0, 0, 0, 1);
		const sparks = new THREE.InstancedMesh(new THREE.ShapeGeometry(star, 4), sparkMat, 40);
		const place = new THREE.Object3D();
		const scatter = (mesh: THREE.InstancedMesh, size: () => number) => {
			for (let i = 0; i < mesh.count; i++) {
				// Mostly ahead and above, where the camera looks.
				place.position.set((rand() - 0.5) * 2.4, 0.04 + rand() * 0.9, -0.25 - rand()).normalize().multiplyScalar(120);
				place.lookAt(0, 0, 0);
				const s = size();
				place.scale.set(s, s, 1);
				place.updateMatrix();
				mesh.setMatrixAt(i, place.matrix);
			}
			mesh.renderOrder = -1;
			mesh.frustumCulled = false;
		};
		scatter(dots, () => 0.6 + rand() * 1.4);
		scatter(sparks, () => 0.4 + rand() * 0.5);
		sky.add(dots, sparks);
		scene.add(sky);
		themed.push(() => {
			const night = document.documentElement.dataset.time === 'night';
			dots.visible = sparks.visible = night;
			sparkMat.color = color('--star');
		});
		tickers.push((_dt, time) => {
			const t = reduceMotion ? 1 : 0.6 + 0.4 * Math.sin(time * 1.3);
			dotMat.opacity = 0.35 + 0.5 * t;
			sparkMat.opacity = 0.5 + 0.5 * (reduceMotion ? 1 : Math.sin(time * 0.9 + 1) * 0.5 + 0.5);
		});
	}

	// ---------- Nixchan ----------
	const nixMode = document.querySelector<HTMLButtonElement>('[data-nix-mode]');
	// Two of her share one rig: the flat layered sprite, and a 3D figure. A button in the bar picks one.
	const nix = (() => {
		const H = 2.7;
		const W = (H * 525) / 890;
		const seat = { x: 0.381, y: 0.747 };
		const plane = (url: string, pivot: { x: number; y: number }, order: number) => {
			const geo = new THREE.PlaneGeometry(W, H);
			geo.translate((0.5 - pivot.x) * W, (pivot.y - 0.5) * H, 0);
			const mat = new THREE.MeshLambertMaterial({ map: loadTexture(loader, url), transparent: true, alphaTest: 0.02, depthWrite: false });
			const mesh = new THREE.Mesh(geo, mat);
			mesh.renderOrder = order;
			return mesh;
		};
		const root = new THREE.Group();
		const squash = new THREE.Group();
		const flat = new THREE.Group();
		root.add(squash);
		squash.add(flat);
		const legPivot = (p: { x: number; y: number }) => new THREE.Vector3((p.x - seat.x) * W, (seat.y - p.y) * H, -0.01);
		const legs = [
			{ x: 0.286, y: 0.713 },
			{ x: 0.467, y: 0.713 },
		].map((p, i) => {
			const g = new THREE.Group();
			g.position.copy(legPivot(p));
			g.add(plane(i === 0 ? data.art.nix.legL : data.art.nix.legR, p, 10));
			flat.add(g);
			return g;
		});
		const body = plane(data.art.nix.body, seat, 11);
		const blink = plane(data.art.nix.blink, seat, 12);
		blink.position.z = 0.01;
		blink.visible = false;
		flat.add(body, blink);
		// A shadow-only stand-in, since the transparent sprite itself can't cast a proper one.
		const shadowCaster = new THREE.Mesh(new THREE.CircleGeometry(W * 0.36, 16), new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false }));
		shadowCaster.position.set(0.05, H * 0.28, -0.05);
		shadowCaster.scale.y = 1.35;
		shadowCaster.castShadow = true;
		flat.add(shadowCaster);
		const figure = buildNixFigure(data.art.nix.model, nodeLook);
		squash.add(figure.group);
		scene.add(root);
		// Without the model there is only the sprite to show.
		let modelFailed = false;
		figure.ready.then(
			() => {
				loaded = true;
				applyMode();
			},
			() => {
				modelFailed = true;
				if (solid) setSolid(false);
				if (nixMode) nixMode.hidden = true;
			},
		);

		let solid = true;
		try {
			solid = localStorage.getItem('nix-mode') !== '2d';
		} catch {
			// Default to the figure.
		}
		const perchOf = (index: number) => (solid && stops[index].perch3d) || stops[index].perch;
		let loaded = false;
		const applyMode = () => {
			// Until the model has loaded she stays a sprite, so she never vanishes.
			flat.visible = !(solid && loaded);
			figure.group.visible = solid && loaded;
			figureProps.forEach((o) => (o.visible = solid));
		};
		applyMode();

		const from = new THREE.Vector3();
		let scroll = progress();
		let stop = Math.round(scroll);
		const to = perchOf(stop).clone();
		// In 3D she gets about on foot: down from her perch, along the path, up onto the next one.
		// The flat sprite can't walk, so it leaps straight from perch to perch.
		const walks = () => solid && loaded && !reduceMotion;
		function setSolid(value: boolean) {
			solid = value && !modelFailed;
			applyMode();
			// Wherever she was on the path, she starts over sitting on the perch in view.
			onPath = false;
			free = false;
			stop = s = Math.round(progress());
			jump = 1;
			landing = 'perch';
			trick = null;
			root.rotation.z = 0;
			to.copy(perchOf(stop));
			root.position.copy(to);
			hop = reduceMotion ? 0 : 1;
			squashSpring.velocity -= 5;
		}
		root.position.copy(to);
		let onPath = false;
		let s = stop; // where she is along the path, counted in stops
		let jump = 1; // 0 → 1 while airborne
		let jumpTime = 1;
		let arc = 0;
		/** Where a leap puts her: on the path to stroll, on a perch to sit, or on the ground to be steered. */
		let landing: 'path' | 'perch' | 'free' = 'perch';
		// Walking about freely: she is steered with the keys rather than following the scroll.
		let roam = false;
		let free = false;
		const steer = new THREE.Vector3();
		let running = false;
		const vel = new THREE.Vector3();
		let facing = 1;
		let turn = 0;
		let heading = 0;
		let nextBlink = 2;
		let hop = 0;
		const squashSpring = new Spring(160, 10);
		const was = new THREE.Vector3();
		// Clicking the 3D figure has her show off one move after another, then sit back down.
		const tricks = [
			{ clip: 'Wave', time: 3.2 },
			{ clip: 'Hop', time: 0 },
			{ clip: 'Walk', time: 3 },
			{ clip: 'Run', time: 2.4 },
		] as const;
		let nextTrick = 0;
		let trick: (typeof tricks)[number] | null = null;
		let trickLeft = 0;
		// Which way she turns to walk or run on the spot: towards the path, where there is room.
		let trickSide = 1;
		// While she walks or runs she keeps her eyes on the way ahead.
		const zero = new THREE.Vector2();
		/** The clip she's on the path in, and how fast it plays. */
		let gait: NixClip = 'Idle';
		let gaitSpeed = 1;

		/** The jump clip for the leap she's in, and for a hop. */
		let leapClip: NixJump = 'Jump';
		let hopClip: NixJump = 'Jump';
		const onFeet = () => free || onPath;
		const leap = (target: THREE.Vector3, land: typeof landing) => {
			// Called before she's moved, so she still knows if she's leaving a seat or her feet.
			leapClip = onFeet() ? (land === 'perch' ? 'JumpUp' : 'JumpStand') : land === 'perch' ? 'Jump' : 'JumpDown';
			from.copy(root.position);
			to.copy(target);
			const distance = from.distanceTo(to);
			jumpTime = reduceMotion ? 0.01 : 0.55 + Math.min(distance, 60) * 0.012;
			arc = reduceMotion ? 0 : 1.2 + Math.min(distance, 60) * 0.07;
			jump = 0;
			landing = land;
			trick = null;
			facing = to.x < from.x ? -1 : 1;
			flat.scale.x = facing;
			heading = Math.atan2(to.x - from.x, to.z - from.z);
			squashSpring.velocity -= 4;
		};

		/** Walk her along the path towards where the page has scrolled to; returns her speed. */
		const stroll = (dt: number) => {
			const want = Math.round(scroll);
			// Close to a stop, she heads for it rather than keeping pace with the scroll.
			const settling = Math.abs(scroll - want) < 0.3;
			const target = settling ? want : THREE.MathUtils.clamp(scroll, 0, stops.length - 1);
			const leg = legLength[THREE.MathUtils.clamp(Math.floor(s), 0, legLength.length - 1)];
			const gap = (target - s) * leg;
			// She dawdles over a little way and sprints to catch up over a long one.
			const speed = Math.min(11, Math.abs(gap) * 2.2 + 0.8);
			const step = Math.sign(gap) * Math.min(Math.abs(gap), speed * dt);
			s += step / leg;
			was.copy(root.position);
			pathAt(s, root.position);
			const moved = root.position.distanceTo(was);
			if (moved > 1e-4) heading = Math.atan2(root.position.x - was.x, root.position.z - was.z);
			if (settling && Math.abs(s - want) < 1e-3) {
				s = want;
				stop = want;
				leap(perchOf(want), 'perch');
				onPath = false;
			}
			return moved / Math.max(dt, 1e-4);
		};

		const WALK = 3;
		const RUN = 7.5;
		/** Steer her about the ground with the keys; returns her speed. */
		const drive = (dt: number) => {
			vel.lerp(steer.clone().multiplyScalar(running ? RUN : WALK), 1 - Math.exp(-10 * dt));
			was.copy(root.position);
			root.position.addScaledVector(vel, dt);
			root.position.y = FLOOR_Y;
			collide(root.position);
			const moved = Math.hypot(root.position.x - was.x, root.position.z - was.z);
			if (vel.lengthSq() > 0.04) heading = Math.atan2(vel.x, vel.z);
			return moved / Math.max(dt, 1e-4);
		};

		return {
			root,
			squash,
			get solid() {
				return solid;
			},
			setSolid,
			/** Resolves once the 3D figure is in. */
			ready: figure.ready,
			/** Whether she can get about on foot just now: the 3D figure, loaded, with motion allowed. */
			get canWalk() {
				return walks();
			},
			/** The stop she belongs to: the one she sits on, or last sat on or was sent up to. */
			get stop() {
				return stop;
			},
			get state() {
				return jump < 1 ? 'air' : free ? 'free' : onPath ? 'path' : 'perched';
			},
			/** The stop she is standing by or sitting on, or -1 when she's out on her own. */
			get near() {
				if (!roam) return Math.round(scroll);
				if (!free && !onPath) return stop;
				return stationNear(root.position);
			},
			/** Switch between walking her about with the keys and following the scroll. */
			setRoam(on: boolean) {
				if (on === roam) return;
				roam = on;
				if (on) {
					// Out on the path she just carries on from where she is.
					if (jump < 1 && landing === 'path') landing = 'free';
					if (onPath) {
						onPath = false;
						free = true;
					}
				} else {
					steer.set(0, 0, 0);
					vel.set(0, 0, 0);
					if (free || (jump < 1 && landing === 'free')) {
						const k = stationNear(root.position, Infinity);
						stop = s = k;
						leap(perchOf(k), 'perch');
						free = false;
					}
				}
			},
			/** The way the keys point, on the ground, and whether Shift is held. */
			steer(direction: THREE.Vector3, run: boolean) {
				steer.copy(direction);
				running = run;
			},
			/** E: sit on the perch she's by, or get down off the one she's on. */
			act() {
				if (!roam || jump < 1) return;
				if (free) {
					const k = stationNear(root.position);
					if (k < 0) return;
					stop = k;
					leap(perchOf(k), 'perch');
					free = false;
				} else if (!onPath) {
					leap(anchors[stop], 'free');
				}
			},
			hop() {
				if (hop > 0 || jump < 1) return;
				hopClip = onFeet() ? 'JumpStand' : 'Jump';
				hop = 1;
				// The landing clip bends her knees, so her feet need no squash of their own.
				if (!onFeet()) squashSpring.velocity -= 3;
			},
			/** Where the page has scrolled to, in stops. */
			follow(p: number) {
				scroll = p;
				if (roam) return;
				const want = Math.round(p);
				// A long shortcut should not leave her running through several off-screen stations.
				if (reduceMotion || Math.abs(p - (onPath ? s : stop)) > 1.45) {
					stop = want;
					s = stop;
					jump = 1;
					hop = 0;
					root.rotation.z = 0;
					onPath = free = false;
					to.copy(perchOf(stop));
					root.position.copy(to);
					return;
				}
				if (jump < 1) return;
				if (walks()) {
					// Off her perch and down to the path as soon as the page starts moving on.
					if (!onPath && Math.abs(p - stop) > 0.3) {
						s = stop;
						leap(pathAt(stop), 'path');
					}
				} else if (onPath || want !== stop) {
					onPath = false;
					stop = want;
					leap(perchOf(want), 'perch');
				}
			},
			poke() {
				if (!walks() || jump < 1 || onPath || free) {
					hopClip = onFeet() ? 'JumpStand' : 'Jump';
					hop = 1;
					if (!(solid && onFeet())) squashSpring.velocity -= solid ? 3 : 5;
					return;
				}
				trick = tricks[nextTrick];
				nextTrick = (nextTrick + 1) % tricks.length;
				trickLeft = trick.time;
				trickSide = root.position.x > pathAt(stop).x ? -1 : 1;
				if (trick.clip === 'Hop') {
					hopClip = 'Jump';
					hop = 1;
					squashSpring.velocity -= 3;
					trick = null;
				}
			},
			tick(dt: number, time: number, look: THREE.Vector2) {
				let speed = 0;
				if (jump < 1) {
					jump = Math.min(1, jump + dt / jumpTime);
					const t = smooth(jump);
					root.position.lerpVectors(from, to, t);
					root.position.y += Math.sin(Math.PI * jump) * arc;
					root.rotation.z = Math.sin(Math.PI * jump) * -0.25 * facing;
					if (jump === 1) {
						// The flat sprite lands with a squash. The figure's landings are in her clips: a soft
						// one onto a seat, and onto her feet a landing clip that bends her knees, so no bounce.
						if (!solid) squashSpring.velocity -= 7;
						else if (landing === 'perch') squashSpring.velocity -= 2;
						root.rotation.z = 0;
						onPath = landing === 'path';
						free = landing === 'free';
						if (landing === 'perch') heading = 0;
					}
				} else if (free) {
					speed = drive(dt);
				} else if (onPath) {
					speed = stroll(dt);
				} else {
					root.position.copy(to);
					// Set off walking and she hops down off her perch first.
					if (roam && steer.lengthSq() > 0 && walks()) leap(anchors[stop], 'free');
				}
				if (hop > 0) {
					hop = Math.max(0, hop - dt * (solid ? 1.5 : 2.4));
					// On her feet she can really spring up; off a seat it's only a little hop.
					root.position.y += Math.sin(Math.PI * (1 - hop)) * (solid && hopClip === 'JumpStand' ? 1.1 : 0.6);
				}
				const sq = squashSpring.step(dt);
				squash.scale.set(1 - sq * 0.12, 1 + sq * 0.18, solid ? 1 - sq * 0.12 : 1);
				const airborne = jump < 1 || hop > 0;
				if (solid) {
					if (trick) {
						trickLeft -= dt;
						if (trickLeft <= 0) trick = null;
					}
					const strolling = trick !== null && trick.clip !== 'Wave';
					if ((onPath || free) && jump === 1) {
						// The gait follows her pace; the clips are cut for about 1.5 (walk) and 4.2 (run) a second.
						const next: NixClip = speed > 3 ? 'Run' : speed > 0.25 ? 'Walk' : 'Idle';
						if (next !== gait) gait = next;
						gaitSpeed = gait === 'Run' ? THREE.MathUtils.clamp(speed / 4.2, 0.8, 2.4) : gait === 'Walk' ? THREE.MathUtils.clamp(speed / 1.5, 0.6, 1.8) : 1;
						figure.play(gait, gaitSpeed);
						// Standing still on the path, she turns round to face the camera.
						if (gait === 'Idle' && onPath) heading = 0;
					} else {
						// Leaping down to her feet, she's already standing when she lands rather than getting up.
						const standingUp = jump < 1 && landing !== 'perch';
						figure.play(trick ? (trick.clip as NixClip) : standingUp ? 'Idle' : 'Sit');
					}
					// The figure faces where she's going, then turns back to the camera once she's sat down.
					const turnTo = jump < 1 && !reduceMotion ? heading : onPath || free ? heading : strolling ? trickSide * 1.15 : 0;
					turn += Math.atan2(Math.sin(turnTo - turn), Math.cos(turnTo - turn)) * (1 - Math.exp(-8 * dt));
					figure.group.rotation.y = turn;
					const flight = jump < 1 ? { t: jump, clip: leapClip } : hop > 0 ? { t: 1 - hop, clip: hopClip } : null;
					const busy = strolling || ((onPath || free) && gait !== 'Idle');
					figure.tick(dt, time, { airborne, look: busy ? zero : look, still: reduceMotion, jump: flight });
				} else {
					legs.forEach((leg, i) => {
						const swingAngle = reduceMotion ? 0 : Math.sin(time * 2.6 + i * Math.PI) * 0.22;
						leg.rotation.z = damp(leg.rotation.z, airborne ? (i === 0 ? 0.5 : 0.35) : swingAngle, 10, dt);
					});
				}
				nextBlink -= dt;
				if (nextBlink < 0) {
					const closed = nextBlink > -0.13;
					blink.visible = closed;
					figure.setBlink(closed);
					if (!closed) nextBlink = 2.5 + Math.random() * 3;
				}
				lantern.position.set(root.position.x + 0.6, root.position.y + 2, root.position.z + 1.5);
			},
		};
	})();
	pickables.push({ object: nix.squash, label: ko ? '닉스쨩' : 'Nixchan', onClick: () => nix.poke(), onHover: () => {} });

	if (nixMode) {
		const label = () => {
			nixMode.querySelector('[data-mode-label]')!.textContent = nix.solid ? '3D' : '2D';
			nixMode.title = ko ? '닉스쨩 모습 바꾸기' : 'Switch between 2D and 3D Nixchan';
			nixMode.setAttribute('aria-pressed', String(nix.solid));
		};
		label();
		nixMode.hidden = false;
		nixMode.addEventListener('click', () => {
			// The flat sprite can't walk, so walking about ends with the 3D figure.
			if (nix.solid) setRoam(false, false);
			nix.setSolid(!nix.solid);
			label();
			roamLabel();
			try {
				localStorage.setItem('nix-mode', nix.solid ? '3d' : '2d');
			} catch {
				// The choice just won't be remembered.
			}
		});
	}

	// ---------- walking about with the keys ----------
	// On a computer, she can be walked about the world with WASD while the mouse drags the camera round
	// her. Phones, the flat sprite and reduced motion keep the scroll tour, which is always one click away.
	const roamButton = document.querySelector<HTMLButtonElement>('[data-roam]');
	const keyhint = document.querySelector<HTMLElement>('[data-keyhint]');
	const keyhintAct = keyhint?.querySelector<HTMLElement>('[data-keyhint-act]') ?? null;
	const finePointer = matchMedia('(hover: hover) and (pointer: fine)').matches;
	const roamable = () => finePointer && nix.canWalk;
	let roam = false;
	const keys = new Set<string>();
	let orbitYaw = 0;
	let orbitPitch = 0.4;
	let orbitDistance = 11;
	const steerDir = new THREE.Vector3();
	const orbitDir = new THREE.Vector3();
	const roamTarget = new THREE.Vector3();
	const wallRay = new THREE.Raycaster();
	let nearShown = -2;
	let actShown = '';
	const roamLabel = () => {
		if (!roamButton) return;
		roamButton.hidden = !roamable();
		const label = roam ? (ko ? '산책길로' : 'Scroll tour') : (ko ? '직접 걷기' : 'Free walk');
		roamButton.querySelector('[data-roam-label]')!.textContent = label;
		roamButton.setAttribute('aria-label', label);
		roamButton.title = roam ? label + ' (Esc)' : label + ' (WASD)';
		roamButton.setAttribute('aria-pressed', String(roam));
	};
	function setRoam(on: boolean, remember = true) {
		on = on && roamable();
		if (leaving >= 0 || on === roam) return;
		// Where she is, asked before she stops being steered, while she still knows.
		const wasNear = nix.near;
		roam = on;
		document.documentElement.classList.toggle('roam', roam);
		nix.setRoam(roam);
		keys.clear();
		if (keyhint) keyhint.hidden = !roam;
		if (roam) {
			// Pick the camera up from wherever the scroll tour left it.
			orbitYaw = Math.atan2(camPos.x - nix.root.position.x, camPos.z - nix.root.position.z);
		} else {
			sections.forEach((section) => section.classList.remove('near'));
			nearShown = -2;
			// Back on the page, scrolled straight to the stop she's at or heading up to, before the
			// scroll tour gets a chance to send her somewhere else.
			const k = wasNear >= 0 ? wasNear : nix.stop;
			sections[k]?.scrollIntoView({ block: 'center', behavior: 'instant' });
			resize();
		}
		roamLabel();
		if (remember) {
			try {
				localStorage.setItem('nix-roam', roam ? 'on' : 'off');
			} catch {
				// The choice just won't be remembered.
			}
		}
	}
	roamButton?.addEventListener('click', () => {
		setRoam(!roam);
		roamButton.blur();
	});
	document.querySelector('a[href="#start"]')?.addEventListener('click', () => setRoam(false));
	addEventListener('hashchange', () => {
		if (roam) setRoam(false);
	});
	nix.ready.then(
		() => {
			roamLabel();
			// A linked stop or a visitor already scrolling takes priority over a remembered walk.
			try {
				if (!location.hash && scrollY === 0 && localStorage.getItem('nix-roam') === 'on') setRoam(true, false);
			} catch {
				// The scroll tour is the default.
			}
		},
		() => {},
	);

	const MOVE_KEYS = ['w', 'a', 's', 'd', 'arrowup', 'arrowdown', 'arrowleft', 'arrowright', 'shift'];
	addEventListener('keydown', (e) => {
		if (!roam || leaving >= 0 || e.ctrlKey || e.metaKey || e.altKey) return;
		const target = e.target instanceof Element ? e.target : null;
		if (target?.closest('input, textarea, select, [contenteditable]')) return;
		const key = controlKey(e);
		if (key === 'escape') setRoam(false);
		else if (MOVE_KEYS.includes(key)) {
			keys.add(key);
			if (key.startsWith('arrow')) e.preventDefault();
		} else if (key === ' ') {
			// Space still presses a focused button or link.
			if (target?.closest('a, button')) return;
			e.preventDefault();
			nix.hop();
		} else if (key === 'e' && !e.repeat) {
			if (nix.state === 'free' && byGate()) walkToGate();
			else nix.act();
		}
	});
	addEventListener('keyup', (e) => keys.delete(controlKey(e)));
	addEventListener('blur', () => keys.clear());
	canvas.addEventListener('pointermove', (e) => {
		if (!roam || !(e.buttons & 1)) return;
		orbitYaw -= e.movementX * 0.006;
		orbitPitch = THREE.MathUtils.clamp(orbitPitch + e.movementY * 0.004, 0.06, 1.15);
	});
	addEventListener(
		'wheel',
		(e) => {
			if (!roam || e.ctrlKey || (e.target instanceof Element && e.target.closest('.card'))) return;
			e.preventDefault();
			orbitDistance = THREE.MathUtils.clamp(orbitDistance * Math.exp(e.deltaY * 0.0012), 4.5, 22);
		},
		{ passive: false },
	);

	// ---------- through the gate ----------
	const warp = document.querySelector<HTMLElement>('[data-warp]');
	/** Counts up from 0 to 1 while she goes through the gate, and the page fades into the sky; -1 before. */
	let leaving = -1;
	/** Which way she's going through: +1 in at the front (towards -z), -1 in at the back. */
	let gateWay = 1;
	/** Pressing E by the gate walks her through it: 1 while she gets in front of it, 2 on the way in. */
	let autoGate = 0;
	/** Where she was last frame, in front of the gate (+) or behind it (-). */
	let gateZWas = 0;
	const gateAim = new THREE.Vector3();
	/** Once the page is all sky: the prologue, then the island. */
	const arrive = () => {
		if (leaving < 0 || leaving === 2) return;
		leaving = 2;
		void playPrologue(data.island).then(() => location.assign(data.island));
	};
	const byGate = () => Math.hypot(nix.root.position.x - portalAt.x, nix.root.position.z - portalAt.z) < PORTAL_RADIUS + 3.5;
	/** Fade the page into the sky and go to the island. Walking about, she carries on through the gate `way`. */
	const leave = (way = 1) => {
		if (leaving >= 0) return;
		leaving = 0;
		gateWay = way;
		autoGate = 0;
		keys.clear();
		warp?.classList.add('on');
		if (!roam || reduceMotion) setTimeout(arrive, reduceMotion ? 0 : 900);
	};
	const story = document.querySelector<HTMLButtonElement>('[data-story]');
	if (story) {
		story.hidden = false;
		story.addEventListener('click', () => {
			setRoam(false);
			leave();
		});
	}
	const walkToGate = () => {
		if (leaving >= 0) return;
		gateWay = nix.root.position.z >= portalAt.z ? 1 : -1;
		autoGate = 1;
	};
	// Coming back with the browser's back button brings the page back as it was left: put her right.
	addEventListener('pageshow', (e) => {
		if (!e.persisted || leaving < 0) return;
		leaving = -1;
		portal.surge = 0;
		nix.root.scale.setScalar(1);
		warp?.classList.remove('on');
		resetPrologue();
	});
	pickables.push({
		object: portal.pickable,
		label: ko ? '하늘문을 지나 닉스쨩의 섬으로' : 'Through the gate to Nixchan’s Island',
		// Walking about, she walks over to it if it's close; otherwise straight there.
		onClick: () => (roam && nix.state === 'free' && Math.hypot(nix.root.position.x - portalAt.x, nix.root.position.z - portalAt.z) < 16 ? walkToGate() : leave()),
	});
	portal.ready.catch(() => {});

	// A feather by the foot of the gate: Hollis's, blown off from under Cloudrest (island/owl.ts).
	// The writing on its quill is the only word anywhere of where she lives. Picking it up (a click)
	// takes it home to her ledge, where it's there the next time Nixchan visits.
	if (loadText('feather') !== '1') {
		const feather = new THREE.Group();
		const vane = new THREE.Shape();
		vane.moveTo(0, 0.1);
		vane.bezierCurveTo(0.16, 0.3, 0.15, 0.75, 0, 0.95);
		vane.bezierCurveTo(-0.12, 0.72, -0.13, 0.3, 0, 0.1);
		const brown = new THREE.MeshLambertMaterial({ color: '#8b6a4e', side: THREE.DoubleSide });
		const cream = new THREE.MeshLambertMaterial({ color: '#ecdcb8', side: THREE.DoubleSide });
		const blade = new THREE.Mesh(new THREE.ShapeGeometry(vane, 10), brown);
		blade.castShadow = true;
		feather.add(blade);
		for (let i = 0; i < 3; i++) {
			const bar = new THREE.Mesh(new THREE.PlaneGeometry(0.2 - i * 0.03, 0.035), cream);
			bar.position.set(0, 0.36 + i * 0.17, 0.004);
			bar.rotation.z = 0.35;
			feather.add(bar);
		}
		const quill = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.012, 1, 5), cream);
		quill.position.y = 0.45;
		feather.add(quill);
		feather.scale.setScalar(0.9);
		const at = new THREE.Vector3(portalAt.x + PORTAL_HALF_WIDTH + 0.9, FLOOR_Y - 0.08, portalAt.z + 0.7);
		feather.position.copy(at);
		feather.rotation.set(0.15, -0.6, -0.42);
		scene.add(feather);
		let flying = -1;
		const pickable: Pickable = {
			object: feather,
			label: ko ? '부엉이 깃털에 작은 글씨가 있어요. “구름 아래, 바위가 늘어진 곳. 나를 찾으러 와. — H.”' : 'An owl\u2019s feather. Tiny writing on the quill: \u201cUnder the clouds, where the rock hangs down. Come and find me. \u2014 H.\u201d',
			onHover: () => (flying < 0 ? (feather.rotation.z = -0.3) : undefined),
			onClick: () => {
				if (flying >= 0) return;
				saveText('feather', '1');
				flying = 0;
				pickables.splice(pickables.indexOf(pickable), 1);
			},
		};
		pickables.push(pickable);
		tickers.push((dt, time) => {
			if (flying < 0) {
				// It stirs in the breeze.
				feather.rotation.z = damp(feather.rotation.z, -0.42 + Math.sin(time * 1.7) * 0.06, 3, dt);
				return;
			}
			if (!feather.parent) return;
			// Picked up, the wind takes it: up and away over the gate, turning as it goes.
			flying += dt;
			feather.position.set(at.x - flying * 0.8, at.y + flying * flying * 1.6 + flying, at.z - flying * 1.5);
			feather.rotation.y += dt * 6;
			feather.scale.setScalar(0.9 * Math.max(0, 1 - flying / 2.2));
			if (flying > 2.2) scene.remove(feather);
		});
	}

	/** The way she's steered while she goes to or through the gate, or null when it's up to the keys. */
	const gateSteer = (dt: number): THREE.Vector3 | null => {
		const p = nix.root.position;
		if (leaving === 2) return steerDir.set(0, 0, 0);
		if (leaving >= 0) {
			leaving = Math.min(1, leaving + dt / 1.1);
			portal.surge = leaving;
			// Into the whirl she goes, smaller and smaller.
			nix.root.scale.setScalar(Math.max(0.001, 1 - smooth(Math.min(1, leaving * 1.4))));
			if (leaving === 1) arrive();
			return steerDir.set(0, 0, -gateWay);
		}
		if (nix.state === 'free') {
			// Stepping through the opening, from either side, takes her.
			const z = p.z - portalAt.z;
			if (Math.sign(z) !== Math.sign(gateZWas) && gateZWas !== 0 && Math.abs(p.x - portalAt.x) < PORTAL_HALF_WIDTH - 0.2 && Math.abs(z) < 1) {
				leave(gateZWas > 0 ? 1 : -1);
			}
			gateZWas = z || gateZWas;
		}
		if (!autoGate) return null;
		if (keys.size || nix.state !== 'free') {
			autoGate = 0;
			return null;
		}
		// Round to the middle of the side she's on, then straight in.
		gateAim.set(portalAt.x, FLOOR_Y, portalAt.z + (autoGate === 1 ? gateWay * 2.2 : -gateWay * 2));
		const to = steerDir.set(gateAim.x - p.x, 0, gateAim.z - p.z);
		if (autoGate === 1 && to.length() < 0.35) autoGate = 2;
		return to.normalize();
	};

	/** One frame of walking about: steer her from the keys, and swing the camera round behind her. */
	const roamFrame = (dt: number) => {
		const held = (...names: string[]) => (names.some((n) => keys.has(n)) ? 1 : 0);
		const forward = held('w', 'arrowup') - held('s', 'arrowdown');
		const right = held('d', 'arrowright') - held('a', 'arrowleft');
		// The keys point the way the camera faces.
		steerDir.set(-Math.sin(orbitYaw) * forward + Math.cos(orbitYaw) * right, 0, -Math.cos(orbitYaw) * forward - Math.sin(orbitYaw) * right);
		if (steerDir.lengthSq() > 1) steerDir.normalize();
		const toGate = gateSteer(dt);
		nix.steer(toGate ?? steerDir, toGate ? false : keys.has('shift'));

		roamTarget.copy(nix.root.position).y += 1.5;
		camLook.x = damp(camLook.x, roamTarget.x, 9, dt);
		camLook.y = damp(camLook.y, roamTarget.y, 6, dt);
		camLook.z = damp(camLook.z, roamTarget.z, 9, dt);
		orbitDir.set(Math.sin(orbitYaw) * Math.cos(orbitPitch), Math.sin(orbitPitch), Math.cos(orbitYaw) * Math.cos(orbitPitch));
		// Never through a station's wall: if one is in the way, come in in front of it.
		let distance = orbitDistance;
		wallRay.set(camLook, orbitDir);
		wallRay.far = orbitDistance;
		const blocked = wallRay.intersectObjects(walls, false)[0];
		if (blocked) distance = Math.max(2.2, blocked.distance - 0.5);
		camPos.copy(camLook).addScaledVector(orbitDir, distance);
		camPos.y = Math.max(camPos.y, FLOOR_Y + 0.6);

		// The card for the station she's by fades in beside her.
		const near = nix.near;
		if (near !== nearShown) {
			nearShown = near;
			sections.forEach((section, i) => section.classList.toggle('near', i === near));
		}
		const side = near >= 0 && !narrow ? -0.13 : 0;
		viewShift = { x: damp(viewShift.x, side, 4, dt), y: damp(viewShift.y, 0, 4, dt) };
		const state = nix.state;
		const act =
			leaving >= 0 ? '' :
			state === 'perched' ? (ko ? '내려오기' : 'get down') :
			state === 'free' && byGate() ? (ko ? '섬으로 가기' : 'go to the island') :
			state === 'free' && near >= 0 ? (ko ? '여기 앉기' : 'sit here') : '';
		if (act !== actShown && keyhintAct) {
			actShown = act;
			keyhintAct.hidden = !act;
			const label = keyhintAct.querySelector('span');
			if (label) label.textContent = act;
		}
	};

	// ---------- camera, scrolling, picking ----------
	const sections = [...document.querySelectorAll<HTMLElement>('[data-stop]')];
	const tip = document.querySelector<HTMLElement>('[data-tip]')!;
	const pointer = new THREE.Vector2(10, 10);
	const parallax = new THREE.Vector2();
	const raycaster = new THREE.Raycaster();
	const camPos = new THREE.Vector3();
	const camLook = new THREE.Vector3();
	const wantPos = new THREE.Vector3();
	const wantLook = new THREE.Vector3();
	const behind = new THREE.Vector3();
	const ahead = new THREE.Vector3();
	let viewShift = { x: 0, y: 0 };
	let width = 0;
	let height = 0;
	let narrow = false;
	let hovered: Pickable | null = null;
	const nixHead = new THREE.Vector3();
	const nixLook = new THREE.Vector2();

	let frames: ReturnType<typeof frameStation>[] = [];
	const bar = document.querySelector<HTMLElement>('.bar')!;
	const trail = document.querySelector<HTMLElement>('.trail')!;
	const cards = sections.map((section) => section.querySelector<HTMLElement>('.card')!);
	const resize = () => {
		width = innerWidth;
		height = innerHeight;
		const landscape = height <= 560 && width / height >= 1.2;
		narrow = width <= 850 && !landscape;
		if (roam) return;
		const top = bar.getBoundingClientRect().bottom;
		const bottom = trail.getBoundingClientRect().top;
		frames = stops.map((stop, i) => {
			const rect = cards[i].getBoundingClientRect();
			return frameStation({
				width, height, top, bottom,
				cardTop: rect.top - sections[i].getBoundingClientRect().top,
				cardRight: rect.right,
				beside: landscape || (!narrow && i !== 0),
			}, stop, camera.fov);
		});
	};
	if (typeof ResizeObserver !== 'undefined') {
		const observer = new ResizeObserver(resize);
		for (const element of [bar, trail, ...cards]) observer.observe(element);
	}

	const target = (p: number) => {
		const i = Math.min(Math.floor(p), stops.length - 2);
		const f = smooth(THREE.MathUtils.clamp(p - i, 0, 1));
		const a = stops[i];
		const b = stops[i + 1];
		const fa = frames[i];
		const fb = frames[i + 1];
		const distance = THREE.MathUtils.lerp(fa.distance, fb.distance, f);
		wantLook.lerpVectors(a.center, b.center, f);
		const swing = THREE.MathUtils.lerp(a.swing, b.swing, f);
		wantPos.set(wantLook.x + swing, wantLook.y + 1.2 + distance * 0.08, wantLook.z + distance);
		// Between stops the camera leaves the stations and walks the path itself, a little behind
		// and above, looking on down the way, so it goes round the stations rather than through them.
		const walk = Math.sin(Math.PI * f) ** 0.7;
		if (walk > 0) {
			const at = i + f;
			pathAt(Math.max(0, at - 0.34), behind);
			pathAt(Math.min(stops.length - 1, at + 0.32), ahead);
			behind.y += 7.5;
			ahead.y += 0.5;
			wantPos.lerp(behind, walk);
			wantLook.lerp(ahead, walk);
		}
		viewShift = { x: THREE.MathUtils.lerp(fa.shiftX, fb.shiftX, f), y: THREE.MathUtils.lerp(fa.shiftY, fb.shiftY, f) };
	};

	const pick = () => {
		if (leaving >= 0) return null;
		raycaster.setFromCamera(pointer, camera);
		// Raycaster also intersects hidden stations and the unused version of Nixchan.
		const hits = raycaster.intersectObjects(pickables.map((p) => p.object), true);
		for (const hit of hits) {
			let obj: THREE.Object3D | null = hit.object;
			let found: Pickable | undefined;
			while (obj?.visible) {
				found ??= pickables.find((p) => p.object === obj);
				obj = obj.parent;
			}
			if (!obj && found) return found;
		}
		return null;
	};

	let downAt: { id: number; x: number; y: number } | null = null;
	const lastPointer = new THREE.Vector2();
	const pointAt = (e: PointerEvent) => {
		lastPointer.set(e.clientX, e.clientY);
		pointer.set((e.clientX / width) * 2 - 1, -(e.clientY / height) * 2 + 1);
	};
	const clearPointer = () => {
		downAt = null;
		pointer.set(10, 10);
		parallax.set(0, 0);
	};
	canvas.addEventListener('pointermove', (e) => {
		if (downAt && Math.hypot(e.clientX - downAt.x, e.clientY - downAt.y) > 8) downAt = null;
		if (e.pointerType !== 'mouse' || e.buttons) return;
		pointAt(e);
		parallax.copy(pointer);
	});
	canvas.addEventListener('pointerleave', clearPointer);
	canvas.addEventListener('pointercancel', clearPointer);
	addEventListener('blur', clearPointer);
	canvas.addEventListener('pointerdown', (e) => {
		clearPointer();
		if (e.isPrimary && e.button === 0) downAt = { id: e.pointerId, x: e.clientX, y: e.clientY };
	});
	canvas.addEventListener('pointerup', (e) => {
		const start = downAt;
		downAt = null;
		if (!start || start.id !== e.pointerId || Math.hypot(e.clientX - start.x, e.clientY - start.y) > 8) return;
		pointAt(e);
		const hit = pick();
		if (e.pointerType !== 'mouse') clearPointer();
		if (!hit) return;
		hit.onClick?.();
		if (hit.href) {
			if (hit.external) open(hit.href, '_blank', 'noopener');
			else location.href = hit.href;
		}
	});
	const applyTheme = () => {
		themed.forEach((f) => f());
		repaints.forEach((f) => f());
	};
	addEventListener('site-time', applyTheme);
	document.documentElement.classList.add('has-3d');
	resize();
	applyTheme();

	let previous = progress();
	target(previous);
	camPos.copy(wantPos);
	camLook.copy(wantLook);

	// The frame: one system in the engine, everything in the order it always has been.
	engine.add({
		resize,
		update(dt, time) {
			if (roam && !roamable()) setRoam(false, false);
			if (roam) {
				roamFrame(dt);
			} else {
				const p = reduceMotion ? Math.round(progress()) : progress();
				target(p);
				if (reduceMotion || Math.abs(p - previous) > 1.4) {
					camPos.copy(wantPos);
					camLook.copy(wantLook);
				} else {
					wantPos.x += parallax.x * 0.8;
					wantPos.y += parallax.y * 0.45;
					const amount = 1 - Math.exp(-5 * dt);
					camPos.lerp(wantPos, amount);
					camLook.lerp(wantLook, amount);
				}
				previous = p;
				nix.follow(p);
			}
			// Portrait screens stand farther back. Keep the current display out of the fog and
			// prevent an earlier wall from getting between the visitor and the display.
			fog.near = Math.max(30, camPos.distanceTo(camLook) + 5);
			fog.far = fog.near + 48;
			stations.forEach((station, i) => { station.visible = roam || i >= Math.floor(previous) - 1; });
			camera.position.copy(camPos);
			camera.lookAt(camLook);
			camera.setViewOffset(width, height, viewShift.x * width, viewShift.y * height, width, height);

			sun.target.position.copy(camLook);
			sun.position.copy(camLook).add(new THREE.Vector3(-7, 13, 12));

			sky.position.copy(camera.position);
			// She looks from where she is on screen towards the pointer.
			if (pointer.x <= 1) {
				nixHead.copy(nix.root.position).y += 1.3;
				nixHead.project(camera);
				nixLook.set((pointer.x - nixHead.x) * 2, (pointer.y - nixHead.y) * 2);
			} else nixLook.set(0, 0);
			nix.tick(dt, time, nixLook);
			tickers.forEach((f) => f(dt, time));

			const hit = pointer.x <= 1 ? pick() : null;
			if (hit !== hovered) {
				hovered = hit;
				hit?.onHover?.();
				canvas.style.cursor = hit ? 'pointer' : '';
				tip.hidden = !hit?.label;
				if (hit) tip.textContent = hit.label;
			}
			if (hit) {
				const right = lastPointer.x > width / 2;
				const below = lastPointer.y > height / 2;
				const x = lastPointer.x + (right ? -14 : 14);
				const y = lastPointer.y + (below ? -16 : 16);
				tip.style.transform = `translate(${x}px, ${y}px) translate(${right ? '-100%' : '0'}, ${below ? '-100%' : '0'})`;
			}
		},
	});
	await engine.start();
}
