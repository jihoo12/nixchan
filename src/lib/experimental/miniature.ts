// The last shelf holds a model of the Island. Its trees are the real Island geometries, scaled
// down, and the land, pier and striped tower share one vertex-coloured mesh.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { colored, palmGeometry, pineGeometry } from '../island/look';

export function islandMiniature() {
	const group = new THREE.Group();
	const parts: THREE.BufferGeometry[] = [];
	const add = (geometry: THREE.BufferGeometry, hex: string, x: number, y: number, z: number) =>
		parts.push(colored(geometry.translate(x, y, z), hex));
	const disc = (top: number, base: number, height: number, y: number, color: string) =>
		add(new THREE.CylinderGeometry(top, base, height, 40), color, 0, y, 0);

	// The round base, with a brass rim and a shallow lagoon.
	disc(2.42, 2.35, .16, .08, '#302e57');
	disc(2.42, 2.42, .055, .1875, '#efb559');
	disc(2.36, 2.42, .075, .2525, '#416aba');
	disc(2.32, 2.36, .075, .3275, '#57bfdf');
	disc(1.98, 2.18, .04, .35, '#92ebda');
	for (const [angle, radius, arc] of [[-.95, 2.15, .65], [.22, 2.18, .5], [1.25, 2.21, .9], [2.28, 2.08, .3], [3.32, 2.19, .7]]) {
		add(new THREE.RingGeometry(radius, radius + .036, 14, 1, angle, arc).rotateX(-Math.PI / 2), '#effffc', 0, .38, 0);
	}
	add(new THREE.CylinderGeometry(1.54, 1.94, .25, 13).scale(1, 1, .88), '#ffe5a1', 0, .49, -.12);
	add(new THREE.CylinderGeometry(1.24, 1.52, .16, 13).scale(1, 1, .86), '#85ca70', -.04, .685, -.24);
	for (const [x, y, z, scale] of [[-1, .68, -.62, .32], [-1.28, .52, .14, .23], [.94, .71, -.7, .26]]) {
		parts.push(pineGeometry(false).scale(scale, scale, scale).translate(x, y, z));
	}
	parts.push(palmGeometry().scale(.24, .24, .24).rotateY(.24).translate(1.16, .6, .32));
	for (const [x, z, scale] of [[-1.5, .58, .24], [-1.25, .75, .16], [.8, .81, .15], [1.74, -.45, .22]]) {
		add(new THREE.DodecahedronGeometry(scale).rotateX(.6), '#b4a8c7', x, .54, z);
	}

	// The old pier, down the beach towards the viewer.
	for (let i = 0; i < 7; i++) {
		add(new THREE.BoxGeometry(.46, .075, .168), i % 2 ? '#b97746' : '#d49052', .24, .645, .99 + i * .18);
	}
	for (const x of [.04, .44]) for (const z of [1.33, 2.04]) {
		add(new THREE.CylinderGeometry(.04, .045, .42, 6), '#92563d', x, .55, z);
	}

	// Five bands, a gallery and the red cap, like the real light at Lighthouse Point.
	const tower = (top: number, bottom: number, height: number, y: number, hex: string) =>
		add(new THREE.CylinderGeometry(top, bottom, height, 16), hex, -.12, y, -.22);
	tower(.58, .66, .2, .85, '#c3b8ce');
	for (let i = 0; i < 5; i++) {
		tower(.42 - (i + 1) * .027, .42 - i * .027, .44, 1.17 + .44 * i, i % 2 ? '#f25f6b' : '#fffaff');
	}
	add(new THREE.BoxGeometry(.22, .4, .12), '#302e57', -.12, 1.15, .15);
	tower(.47, .44, .105, 3.2, '#302e57');
	tower(.02, .41, .4, 3.92, '#f25f6b');
	tower(.035, .035, .17, 4.15, '#302e57');

	const material = new THREE.MeshLambertMaterial({ vertexColors: true });
	const model = new THREE.Mesh(mergeGeometries(parts)!, material);
	model.castShadow = model.receiveShadow = true;
	group.add(model);
	const glass = new THREE.MeshBasicMaterial({ color: '#fff3c9' });
	const lamp = new THREE.Mesh(new THREE.CylinderGeometry(.26, .26, .48, 12), glass);
	lamp.position.set(-.12, 3.49, -.22);
	group.add(lamp);
	const beam = new THREE.Mesh(
		new THREE.ConeGeometry(.34, 2.18, 14, 1, true).translate(0, -1.09, 0).rotateZ(Math.PI / 2),
		new THREE.MeshBasicMaterial({ color: '#fff0a8', transparent: true, opacity: .27, depthWrite: false, blending: THREE.AdditiveBlending }),
	);
	beam.position.copy(lamp.position);
	group.add(beam);

	return {
		group, model,
		theme(night: boolean) {
			glass.color.set(night ? '#ffe680' : '#fff7d6');
			material.emissive.set(night ? '#141025' : '#000000');
			beam.visible = night;
		},
		tick(time: number) {
			beam.rotation.y = -.5 + time * .7;
		},
	};
}
