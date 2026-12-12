import { readText, writeText } from './nixkit/save';

// The studio clock, the cottage bed and the clock beyond the rift change the same sky.
export function setTime(next: 'day' | 'night') {
	document.documentElement.dataset.time = next;
	writeText('time', next);
	const url = new URL(location.href);
	// A new choice supersedes an hour supplied by an old bookmark. When storage is off,
	// carry that choice in the URL instead.
	if (readText('time') === next) url.searchParams.delete('nix-hour');
	else url.searchParams.set('nix-hour', next === 'night' ? '21' : '12');
	if (url.href !== location.href) history.replaceState(history.state, '', url);
	window.dispatchEvent(new Event('site-time'));
}

export function bindClock() {
	const button = document.querySelector<HTMLButtonElement>('[data-clock]');
	if (!button) return;
	button.hidden = false;
	button.addEventListener('click', () => {
		setTime(document.documentElement.dataset.time === 'night' ? 'day' : 'night');
		button.blur();
	});
}
