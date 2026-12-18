import { error } from '@sveltejs/kit';
import { GUIDE_APPS } from '$lib/ui/export-guide';
import type { EntryGenerator, PageLoad } from './$types';

export const prerender = true;

export const entries: EntryGenerator = () => [
	{},
	...GUIDE_APPS.flatMap((app) => [{ app: app.id }, ...app.methods.slice(1).map((method) => ({ app: app.id, method: method.id }))])
];

export const load: PageLoad = ({ params }) => {
	const app = params.app ? GUIDE_APPS.find((candidate) => candidate.id === params.app) : GUIDE_APPS[0];
	const method = params.method ? app?.methods.find((candidate) => candidate.id === params.method) : app?.methods[0];
	if (!app || !method) error(404, 'This guide page does not exist.');
	return { app, method };
};
