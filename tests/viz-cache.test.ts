import { describe, expect, it } from 'vitest';
import { memo, resetVizCaches } from '../src/lib/draw/viz-cache-registry';

describe('memo', () => {
	it('recomputes only when an input changes or a new transcript loads', () => {
		let runs = 0;
		const words = [1, 2];
		const count = (bins: number, list = words) => memo('test', [list, bins], () => ++runs);
		expect([count(4), count(4), count(8), count(8), count(8, [1, 2])]).toEqual([1, 1, 2, 2, 3]);
		resetVizCaches();
		expect(count(8, words)).toBe(4);
	});
});
