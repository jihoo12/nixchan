// The 3D studio is rendered in both languages. The Island reads ?lang= or the saved preference.
import { to } from './lib/base';

export type Lang = 'en' | 'ko';

/** For the old bilingual profile bookmarks. */
export const langPaths = () => [{ params: { lang: undefined } }, { params: { lang: 'ko' } }];
export const routeLang = (param: string | undefined): Lang => (param === 'ko' ? 'ko' : 'en');

export const localize = (path: string, lang: Lang) => to(lang === 'ko' ? `/ko${path}` : path);

export const pairAlternates = (path: string) => [
	{ hreflang: 'en', href: localize(path, 'en') },
	{ hreflang: 'ko', href: localize(path, 'ko') },
	{ hreflang: 'x-default', href: localize(path, 'en') },
];

export const ogLocale = (lang: Lang) => (lang === 'ko' ? 'ko_KR' : 'en_US');
