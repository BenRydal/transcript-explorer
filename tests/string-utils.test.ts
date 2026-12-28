import { describe, expect, it } from 'vitest';
import { stripPunctuation } from '../src/lib/core/string-utils';

describe('stripPunctuation', () => {
	it.each([
		['tide', 'tide'],
		['tide.', 'tide'],
		['...tide?!', 'tide'],
		['a.b', 'a.b'],
		['?', ''],
		['', ''],
		['"tide"', '"tide"']
	])('turns %j into %j', (word, stripped) => expect(stripPunctuation(word)).toBe(stripped));
});
