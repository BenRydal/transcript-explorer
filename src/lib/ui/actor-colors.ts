import type { SpeakerRole } from '../../models/user';
import { ACTOR_GROUPS, actorGroupOf } from '../draw/actor-groups';

const SYSTEM_HUE = '#999999';
const UNKNOWN_HUE = '#56B4E9';

const MIN_LIGHTNESS = 24;
const MAX_LIGHTNESS = 76;

const SATURATION_ALTERNATION = 12;

function hexToHsl(hex: string): [number, number, number] {
	const clean = hex.replace('#', '');
	const r = parseInt(clean.slice(0, 2), 16) / 255;
	const g = parseInt(clean.slice(2, 4), 16) / 255;
	const b = parseInt(clean.slice(4, 6), 16) / 255;
	const max = Math.max(r, g, b);
	const min = Math.min(r, g, b);
	const l = (max + min) / 2;
	if (max === min) return [0, 0, l * 100];
	const d = max - min;
	const s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
	let h: number;
	if (max === r) h = ((g - b) / d + (g < b ? 6 : 0)) / 6;
	else if (max === g) h = ((b - r) / d + 2) / 6;
	else h = ((r - g) / d + 4) / 6;
	return [h * 360, s * 100, l * 100];
}

function hslToHex(h: number, s: number, l: number): string {
	const sN = s / 100;
	const lN = l / 100;
	const c = (1 - Math.abs(2 * lN - 1)) * sN;
	const x = c * (1 - Math.abs(((h / 60) % 2) - 1));
	const m = lN - c / 2;
	let rgb: [number, number, number];
	if (h < 60) rgb = [c, x, 0];
	else if (h < 120) rgb = [x, c, 0];
	else if (h < 180) rgb = [0, c, x];
	else if (h < 240) rgb = [0, x, c];
	else if (h < 300) rgb = [x, 0, c];
	else rgb = [c, 0, x];
	const hex = rgb.map((v) =>
		Math.round((v + m) * 255)
			.toString(16)
			.padStart(2, '0')
	);
	return `#${hex.join('')}`;
}

function shadeFor(base: string, position: number, size: number): string {
	if (size <= 1) return base.toLowerCase();
	const [h, s] = hexToHsl(base);
	const t = position / (size - 1);
	const lightness = MIN_LIGHTNESS + t * (MAX_LIGHTNESS - MIN_LIGHTNESS);
	const saturation = Math.min(100, Math.max(0, s + (position % 2 === 0 ? 0 : -SATURATION_ALTERNATION)));
	return hslToHex(h, saturation, Math.min(MAX_LIGHTNESS, Math.max(MIN_LIGHTNESS, lightness)));
}

function baseHue(role: SpeakerRole | undefined): string {
	if (!role) return UNKNOWN_HUE;
	return role === 'system' ? SYSTEM_HUE : ACTOR_GROUPS[actorGroupOf(role)].color;
}

export function assignActorColors(speakers: readonly string[], roles: ReadonlyMap<string, SpeakerRole>): Map<string, string> {
	const families = new Map<SpeakerRole | undefined, string[]>();
	for (const speaker of speakers) {
		const key = roles.get(speaker);
		const bucket = families.get(key);
		if (bucket) bucket.push(speaker);
		else families.set(key, [speaker]);
	}

	const colors = new Map<string, string>();
	for (const [key, members] of families) {
		const base = baseHue(key);
		members.forEach((speaker, i) => {
			colors.set(speaker, shadeFor(base, i, members.length).toLowerCase());
		});
	}
	return colors;
}
