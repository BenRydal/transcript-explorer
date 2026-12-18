export function round3(value: number): number {
	return Math.round(value * 1000) / 1000;
}

export function isoToMs(iso: string): number {
	return Date.parse(iso) || 0;
}

export function secondsSince(ms: number, startMs: number): number {
	return round3((ms - startMs) / 1000);
}
