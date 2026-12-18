export const MIN_FLOWER_RADIUS = 25;

export const MIN_AI_FLOWER_RADIUS = 40;

export const FLOOR_MAX_SHARE = 0.6;

export function bloomFloor(maxRadius: number, isAi: boolean): number {
	return Math.min(isAi ? MIN_AI_FLOWER_RADIUS : MIN_FLOWER_RADIUS, maxRadius * FLOOR_MAX_SHARE);
}

export function flowerRadius(wordCount: number, domainMax: number, maxRadius: number, isAi: boolean): number {
	if (maxRadius <= 0) return 0;

	const floor = bloomFloor(maxRadius, isAi);
	if (domainMax <= 0 || wordCount <= 0) return floor;

	const t = Math.sqrt(Math.min(1, wordCount / domainMax));
	return floor + t * (maxRadius - floor);
}

export function stemFraction(turnCount: number, domainMax: number, useSqrtScaling: boolean): number {
	if (domainMax <= 0) return 0;
	const ratio = Math.min(1, Math.max(0, turnCount / domainMax));
	return useSqrtScaling ? Math.sqrt(ratio) : ratio;
}
