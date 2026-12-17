import { beforeEach, describe, expect, it, vi } from 'vitest';
import { get } from 'svelte/store';

vi.mock('$app/environment', () => ({ browser: true }));

import { getPersistedTimestamp, restoreState, saveState } from '../src/lib/core/persistence';
import { parseCSVRows } from '../src/lib/core/csv-txt-parser';
import { createTranscriptFromParsedText } from '../src/lib/core/transcript-factory';
import { autosaveStatus } from '../src/stores/autosaveStore';
import { Transcript } from '../src/models/transcript';
import TranscriptStore from '../src/stores/transcriptStore';
import TranscriptTitleStore from '../src/stores/transcriptTitleStore';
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

	it('brings back every word, code and timing label of a long transcript', () => {
		const content = Array(150_000).fill('word').join(' ');
		const rows = [
			{ te_source_kind: 'ai', speaker: 'Claude', content, start: 0, end: 9, provenance: 'estimated' },
			{ te_source_kind: 'ai', speaker: 'User', content: 'Thanks a lot', start: 9, end: 10, provenance: 'measured' }
		];
		const { transcript, users } = createTranscriptFromParsedText(parseCSVRows(rows));
		transcript.wordArray[2].codes = ['praise'];
		TranscriptStore.set(transcript);
		UserStore.set(users);
		TranscriptTitleStore.set('Pilot session');
		saveState();
		expect(localStorage.getItem('transcript-explorer-autosave')!.length).toBeLessThan(1_000_000);

		TranscriptStore.set(new Transcript());
		TranscriptTitleStore.set('');
		expect(restoreState()).toBe(true);
		expect(get(TranscriptStore).wordArray).toEqual(transcript.wordArray);
		expect(get(TranscriptTitleStore)).toBe('Pilot session');
	});

	it('says so and drops the older copy when the browser has no room', () => {
		show(10);
		saveState();
		expect(getPersistedTimestamp()).not.toBeNull();
		vi.spyOn(localStorage, 'setItem').mockImplementation(() => {
			throw new DOMException('full', 'QuotaExceededError');
		});
		saveState();
		expect(getPersistedTimestamp()).toBeNull();
		expect(get(autosaveStatus)).toBe('tooLarge');
	});
});
