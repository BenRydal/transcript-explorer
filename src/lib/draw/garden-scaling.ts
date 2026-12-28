export const MIN_FLOWER_SIZE = 25;

export const MIN_AI_FLOWER_SIZE = 40;

export const FLOOR_MAX_SHARE = 0.6;

export function bloomFloor(maxSize: number, isAi: boolean): number {
	return Math.min(isAi ? MIN_AI_FLOWER_SIZE : MIN_FLOWER_SIZE, maxSize * FLOOR_MAX_SHARE);
}

export function flowerSize(wordCount: number, domainMax: number, maxSize: number, isAi: boolean): number {
	if (maxSize <= 0) return 0;

	const floor = bloomFloor(maxSize, isAi);
	if (domainMax <= 0 || wordCount <= 0) return floor;

	const t = Math.sqrt(Math.min(1, wordCount / domainMax));
	return floor + t * (maxSize - floor);
}

export function stemFraction(turnCount: number, domainMax: number, useSqrtScaling: boolean): number {
	if (domainMax <= 0) return 0;
	const ratio = Math.min(1, Math.max(0, turnCount / domainMax));
	return useSqrtScaling ? Math.sqrt(ratio) : ratio;
}
