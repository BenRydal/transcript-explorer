export const MIN_CELL_OPACITY = 45;

export const MAX_CELL_OPACITY = 230;

export const EMPTY_CELL_OPACITY = 60;

export function cellOpacity(wordCount: number, domainMax: number, useLogScaling: boolean): number {
	if (wordCount <= 0) return 0;
	if (domainMax <= 0) return MAX_CELL_OPACITY;
	const t = useLogScaling ? Math.log1p(wordCount) / Math.log1p(domainMax) : wordCount / domainMax;
	return MIN_CELL_OPACITY + Math.min(1, t) * (MAX_CELL_OPACITY - MIN_CELL_OPACITY);
}

export const BIN_COUNT_AUTO = 121;
export const BIN_COUNT_MIN = 4;
export const BIN_COUNT_MAX = 120;

export function isAutoBinCount(value: number): boolean {
	return value >= BIN_COUNT_AUTO;
}
