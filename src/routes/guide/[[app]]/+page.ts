import { error } from '@sveltejs/kit';
import { GUIDE_APPS } from '$lib/ui/export-guide';
import type { EntryGenerator, PageLoad } from './$types';

export const prerender = true;

export const entries: EntryGenerator = () => [{}, ...GUIDE_APPS.map((app) => ({ app: app.id }))];

export const load: PageLoad = ({ params }) => {
	const app = params.app ? GUIDE_APPS.find((candidate) => candidate.id === params.app) : GUIDE_APPS[0];
	if (!app) error(404, 'This guide page does not exist.');
	return { app };
};
