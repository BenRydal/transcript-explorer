import { beforeEach, describe, expect, it, vi } from 'vitest';
import { get } from 'svelte/store';

vi.mock('$app/environment', () => ({ browser: true }));

import { getPersistedTimestamp, saveState } from '../src/lib/core/persistence';
import { parseCSVRows } from '../src/lib/core/csv-txt-parser';
import { createTranscriptFromParsedText } from '../src/lib/core/transcript-factory';
import { autosaveStatus } from '../src/stores/autosaveStore';
import TranscriptStore from '../src/stores/transcriptStore';
import UserStore from '../src/stores/userStore';

function show(words: number) {
	const content = Array(words).fill('word').join(' ');
	const { transcript, users } = createTranscriptFromParsedText(parseCSVRows([{ speaker: 'Ada', content, start: 0, end: 9 }]));
	TranscriptStore.set(transcript);
	UserStore.set(users);
}

describe('autosave', () => {
	beforeEach(() => {
		const saved = new Map<string, string>();
		vi.stubGlobal('localStorage', {
			getItem: (key: string) => saved.get(key) ?? null,
			setItem: (key: string, value: string) => saved.set(key, value),
			removeItem: (key: string) => saved.delete(key)
		});
	});

	it('says so and drops the older copy when a transcript grows too large to save', () => {
		show(40_000);
		saveState();
		expect(getPersistedTimestamp()).not.toBeNull();
		show(40_001);
		saveState();
		expect(getPersistedTimestamp()).toBeNull();
		expect(get(autosaveStatus)).toBe('tooLarge');
	});
});
