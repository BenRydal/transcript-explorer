export const MIN_BUBBLE_SIZE = 5;

const SIZE_EXPONENT = 0.5;

export function turnBubbleHeight(turnLength: number, domainMax: number, lane: number, useAreaScaling: boolean): number {
	if (domainMax <= 0) return useAreaScaling ? MIN_BUBBLE_SIZE : 0;
	const ratio = Math.min(1, turnLength / domainMax);
	if (!useAreaScaling) return ratio * lane;
	return Math.max(MIN_BUBBLE_SIZE, Math.pow(ratio, SIZE_EXPONENT) * lane);
}

export interface BubbleTick {
	words: number;
	halfHeight: number;
}

export function bubbleScaleTicks(domainMax: number, lane: number, useAreaScaling: boolean, maxTicks = 3): BubbleTick[] {
	if (!(domainMax > 0) || !(lane > 0)) return [];

	const ticks: BubbleTick[] = [];
	for (let value = 10; value <= domainMax; value *= 10) {
		const halfHeight = turnBubbleHeight(value, domainMax, lane, useAreaScaling) / 2;
		if (halfHeight >= 6) ticks.push({ words: value, halfHeight });
	}

	return ticks.slice(-maxTicks);
}
