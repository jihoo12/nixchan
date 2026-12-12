// The Korean studio and the language switch remember the visitor's choice. The Island and
// its rooms use that language unless the URL requests ?lang=ko or ?lang=en for this visit.
import type { Lang } from '../../i18n';

export type { Lang };

export const lang: Lang = (() => {
	try {
		const asked = new URLSearchParams(location.search).get('lang');
		if (asked === 'ko' || asked === 'en') return asked;
		return localStorage.getItem('lang') === 'ko' ? 'ko' : 'en';
	} catch {
		return 'en';
	}
})();

/** Pick the words for the page's language. */
export const pick = <T>(words: Record<Lang, T>): T => words[lang];

/** Whether a Korean word ends in a final consonant (받침); anything not Hangul counts as not. */
const closed = (word: string) => {
	const code = word.charCodeAt(word.length - 1) - 0xac00;
	return code >= 0 && code <= 11171 && code % 28 !== 0;
};

/** A Korean word with the particle that fits it: josa('당근', '이', '가') is 당근이, josa('순무', '이', '가') is 순무가. */
export const josa = (word: string, afterClosed: string, afterOpen: string) => word + (closed(word) ? afterClosed : afterOpen);
