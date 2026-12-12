// The studio's sky gate can show a visitor their discoveries without building the terrain or
// loading the Island's renderer. These IDs are the ones the map already saves.
import type { Lang } from '../../i18n';

const names = {
	pier: { en: 'The Old Pier', ko: '오래된 부두' },
	summit: { en: 'Snowcap Summit', ko: '눈 덮인 정상' },
	lighthouse: { en: 'Lighthouse Point', ko: '등대곶' },
	camp: { en: 'Campfire Clearing', ko: '모닥불 터' },
	stones: { en: 'The Standing Stones', ko: '선돌' },
	islet: { en: 'Lonely Islet', ko: '외딴섬' },
	buoy: { en: 'The Far Buoy', ko: '먼바다 부표' },
	garden: { en: "Nixchan's Garden", ko: '닉스쨩의 텃밭' },
	village: { en: 'Market Village', ko: '장터 마을' },
	house: { en: "Nixchan's House", ko: '닉스쨩의 집' },
	forge: { en: 'The Old Forge', ko: '옛 대장간' },
	windspout: { en: 'The Windspout', ko: '바람기둥' },
	sky: { en: 'Cloudrest', ko: '구름쉼터' },
	temple: { en: 'Temple of the Winds', ko: '바람의 신전' },
	spire: { en: 'The Sky Spire', ko: '하늘 첨탑' },
};

export function place(id: keyof typeof names, lang: Lang) {
	return { id, name: names[id][lang] };
}

export function discoveries(saved: unknown, lang: Lang) {
	if (!Array.isArray(saved)) return '';
	const count = Object.keys(names).filter((id) => saved.includes(id)).length;
	if (!count) return '';
	const total = Object.keys(names).length;
	return lang === 'ko'
		? `섬에서 찾은 장소 ${count} / ${total}곳`
		: `${count} of ${total} places discovered`;
}
