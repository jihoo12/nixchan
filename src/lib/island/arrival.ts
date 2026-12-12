import { localize } from '../../i18n';
import { withOptions } from '../travel';
import { bindClock } from '../clock';
import { lang, pick } from './lang';

// Keep the way back usable while the renderer and each area's models load, including when
// a bundle fails to download or the browser turns down both graphics backends.
export async function enterWorld(start: () => Promise<boolean>) {
	const screen = document.querySelector<HTMLElement>('[data-loading]')!;
	const status = screen.querySelector<HTMLElement>('[data-loading-note]')!;
	const retry = screen.querySelector<HTMLButtonElement>('[data-retry]')!;
	bindClock();
	for (const link of document.querySelectorAll<HTMLAnchorElement>('[data-studio-home], [data-return]')) {
		const path = link.hasAttribute('data-studio-home') ? localize('/', lang) : link.getAttribute('href')!;
		const update = () => { link.href = withOptions(path); };
		addEventListener('site-time', update);
		update();
	}
	if (lang === 'ko') {
		for (const el of document.querySelectorAll<HTMLElement>('[data-ui-ko]')) {
			el.lang = lang;
			el.textContent = el.dataset.uiKo!;
		}
		for (const el of document.querySelectorAll<HTMLElement>('[data-ui-label-ko]')) {
			el.lang = lang;
			el.setAttribute('aria-label', el.dataset.uiLabelKo!);
		}
	}
	status.hidden = false;
	try {
		if (await start()) {
			screen.hidden = true;
			return;
		}
		status.textContent = pick({
			en: 'To play, enable WebGPU or WebGL 2 in your browser.',
			ko: '플레이하려면 브라우저에서 WebGPU 또는 WebGL 2를 켜 주세요.',
		});
	} catch (error) {
		status.textContent = pick({
			en: 'The scene couldn’t load. Please try again.',
			ko: '장면을 불러오지 못했어요. 다시 시도해 주세요.',
		});
		console.warn('Could not load the scene.', error);
	}
	retry.hidden = false;
	retry.addEventListener('click', () => location.reload());
}
