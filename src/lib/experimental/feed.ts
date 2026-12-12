// Jihoo's /home-scene.json supplies up to three items at each stop. A missing feed (e.g. the
// local dev server) or an incomplete row should never prevent a walk down the path.
interface Link { title: string; href: string }
export interface Feed {
	projects: (Link & { tagline: string; language: string; commits: number })[];
	posts: (Link & { description: string; date: string })[];
	comics: (Link & { image: string })[];
}

export interface StudioData extends Feed {
	art: {
		thinking: string;
		nix: { body: string; legL: string; legR: string; blink: string; model: string };
		portal: string;
	};
	about: string;
	island: string;
}

const line = (value: unknown) => typeof value === 'string' ? value.trim() : '';
const path = (value: unknown) => /^\/(?![\\/])/.test(line(value)) ? line(value) : '';

export function readFeed(data: unknown, fallback: Feed): Feed {
	if (!data || typeof data !== 'object') return fallback;
	const source = data as Record<string, unknown>;
	const rows = (key: keyof Feed) => {
		const list = source[key];
		return Array.isArray(list) ? list.filter((row): row is Record<string, unknown> => row && line(row.title)).slice(0, 3) : [];
	};
	const projects = rows('projects').filter((row) => /^https:\/\/github\.com\//.test(line(row.href))).map((row) => ({
		title: line(row.title), href: line(row.href), tagline: line(row.tagline), language: line(row.language),
		commits: typeof row.commits === 'number' && Number.isSafeInteger(row.commits) && row.commits > 0 ? row.commits : 0,
	}));
	const posts = rows('posts').filter((row) => path(row.href).startsWith('/blog/')).map((row) => ({
		title: line(row.title), href: path(row.href), description: line(row.description), date: line(row.date),
	}));
	const comics = rows('comics').filter((row) => path(row.href).startsWith('/comics/') && path(row.image)).map((row) => ({
		title: line(row.title), href: path(row.href), image: path(row.image),
	}));
	return {
		projects: projects.length ? projects : fallback.projects,
		posts: posts.length ? posts : fallback.posts,
		comics: comics.length ? comics : fallback.comics,
	};
}
