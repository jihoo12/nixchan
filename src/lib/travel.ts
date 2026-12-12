// Carry rendering and language overrides along the path, through the gate and through the
// Island's doors. "from" belongs to a single arrival. Only the destination can set it.
export function withOptions(path: string, search: string = location.search): string {
	const url = new URL(path, 'https://jihoo12.github.io');
	const options = new URLSearchParams(search);
	for (const key of ['lang', 'webgl', 'nix-hour', 'quality']) {
		const value = options.get(key);
		if (value === null || url.searchParams.has(key)) continue;
		if (key === 'lang' && value !== 'ko' && value !== 'en') continue;
		if (key === 'quality' && value !== 'high' && value !== 'low') continue;
		url.searchParams.set(key, value);
	}
	return url.pathname + url.search + url.hash;
}
