import { browser } from '$app/environment';
import { get } from 'svelte/store';
import { DataPoint, type TimingProvenance } from '../../models/dataPoint';
import { Transcript, type TimingMode, type SourceKind } from '../../models/transcript';
import type { User, SpeakerRole } from '../../models/user';
import TranscriptStore from '../../stores/transcriptStore';
import UserStore from '../../stores/userStore';
import TranscriptTitleStore from '../../stores/transcriptTitleStore';
import CodeStore, { type CodeEntry } from '../../stores/codeStore';
import FiltersStore from '../../stores/filtersStore';
import { autosaveStatus } from '../../stores/autosaveStore';

const STORAGE_KEY = 'transcript-explorer-autosave';

interface PersistedDataPoint {
	speaker: string;
	turnNumber: number;
	startTime: number;
	endTime: number;
	word: string;
	codes?: string[];
	provenance?: TimingProvenance;
}

function sameSpan(a: DataPoint, b: DataPoint): boolean {
	return (
		a.speaker === b.speaker &&
		a.turnNumber === b.turnNumber &&
		a.startTime === b.startTime &&
		a.endTime === b.endTime &&
		a.provenance === b.provenance &&
		a.codes.length === b.codes.length &&
		a.codes.every((code, index) => code === b.codes[index])
	);
}

function joinWords(words: DataPoint[]): PersistedDataPoint[] {
	const spans: { first: DataPoint; words: string[] }[] = [];
	for (const word of words) {
		const last = spans.at(-1);
		if (last && sameSpan(last.first, word)) last.words.push(word.word);
		else spans.push({ first: word, words: [word.word] });
	}
	return spans.map(({ first, words }) => ({
		speaker: first.speaker,
		turnNumber: first.turnNumber,
		startTime: first.startTime,
		endTime: first.endTime,
		word: words.join(' '),
		codes: first.codes.length > 0 ? first.codes : undefined,
		provenance: first.provenance
	}));
}

interface PersistedTranscript {
	wordArray: PersistedDataPoint[];
	totalTimeInSeconds: number;
	totalConversationTurns: number;
	totalNumOfWords: number;
	largestTurnLength: number;
	largestNumOfWordsByASpeaker: number;
	largestNumOfTurnsByASpeaker: number;
	maxCountOfMostRepeatedWord: number;
	mostFrequentWord: string;
	timingMode: TimingMode;
	sourceKind?: SourceKind;
}

interface PersistedUser {
	enabled: boolean;
	name: string;
	color: string;
	role?: SpeakerRole;
}

interface PersistedState {
	title?: string;
	transcript: PersistedTranscript;
	users: PersistedUser[];
	codes?: CodeEntry[];
	codeColorMode?: boolean;
	showUncoded?: boolean;
	savedAt: number;
}

let debounceTimer: ReturnType<typeof setTimeout> | null = null;

export function saveState(): void {
	if (!browser) return;

	const transcript = get(TranscriptStore);
	const users = get(UserStore);
	const codes = get(CodeStore);
	const config = get(FiltersStore);

	if (transcript.wordArray.length === 0) {
		return;
	}

	// Mark the autosave indicator as in-flight. JSON stringify + a
	// localStorage write are synchronous, but we still flip through
	// 'saving' so users see the state transition even on fast writes.
	autosaveStatus.saving();

	const state: PersistedState = {
		title: get(TranscriptTitleStore),
		transcript: {
			wordArray: joinWords(transcript.wordArray),
			totalTimeInSeconds: transcript.totalTimeInSeconds,
			totalConversationTurns: transcript.totalConversationTurns,
			totalNumOfWords: transcript.totalNumOfWords,
			largestTurnLength: transcript.largestTurnLength,
			largestNumOfWordsByASpeaker: transcript.largestNumOfWordsByASpeaker,
			largestNumOfTurnsByASpeaker: transcript.largestNumOfTurnsByASpeaker,
			maxCountOfMostRepeatedWord: transcript.maxCountOfMostRepeatedWord,
			mostFrequentWord: transcript.mostFrequentWord,
			timingMode: transcript.timingMode,
			sourceKind: transcript.sourceKind
		},
		users: users.map((u) => ({
			enabled: u.enabled,
			name: u.name,
			color: u.color,
			role: u.role
		})),
		codes: codes.length > 0 ? codes : undefined,
		codeColorMode: config.codeColorMode || undefined,
		showUncoded: config.showUncoded === false ? false : undefined,
		savedAt: Date.now()
	};

	try {
		localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
		autosaveStatus.saved();
	} catch (e) {
		console.error('Failed to save state to localStorage:', e);
		clearState();
		if (e instanceof DOMException && e.name === 'QuotaExceededError') autosaveStatus.tooLarge();
		else autosaveStatus.error();
	}
}

export function saveStateDebounced(): void {
	if (debounceTimer) {
		clearTimeout(debounceTimer);
	}
	debounceTimer = setTimeout(() => {
		saveState();
		debounceTimer = null;
	}, 2000);
}

export function saveStateImmediate(): void {
	if (debounceTimer) {
		clearTimeout(debounceTimer);
		debounceTimer = null;
	}
	saveState();
}

export function loadState(): PersistedState | null {
	if (!browser) return null;

	try {
		const stored = localStorage.getItem(STORAGE_KEY);
		if (!stored) return null;
		return JSON.parse(stored) as PersistedState;
	} catch (e) {
		console.error('Failed to load state from localStorage:', e);
		return null;
	}
}

export function restoreState(): boolean {
	const state = loadState();
	if (!state) return false;

	const transcript = new Transcript();
	transcript.wordArray = state.transcript.wordArray.flatMap((dp) =>
		dp.word.split(' ').map((word) => {
			const dataPoint = new DataPoint(dp.speaker, dp.turnNumber, word, dp.startTime, dp.endTime, dp.provenance);
			dataPoint.codes = Array.isArray(dp.codes) ? [...dp.codes] : [];
			return dataPoint;
		})
	);
	transcript.totalTimeInSeconds = state.transcript.totalTimeInSeconds;
	transcript.totalConversationTurns = state.transcript.totalConversationTurns;
	transcript.totalNumOfWords = state.transcript.totalNumOfWords;
	transcript.largestTurnLength = state.transcript.largestTurnLength;
	transcript.largestNumOfWordsByASpeaker = state.transcript.largestNumOfWordsByASpeaker;
	transcript.largestNumOfTurnsByASpeaker = state.transcript.largestNumOfTurnsByASpeaker;
	transcript.maxCountOfMostRepeatedWord = state.transcript.maxCountOfMostRepeatedWord;
	transcript.mostFrequentWord = state.transcript.mostFrequentWord;
	transcript.timingMode = state.transcript.timingMode;
	transcript.sourceKind = state.transcript.sourceKind ?? 'human';

	const users: User[] = state.users.map((u) => ({
		name: u.name,
		color: u.color,
		enabled: u.enabled,
		role: u.role
	}));

	TranscriptTitleStore.set(state.title ?? '');
	TranscriptStore.set(transcript);
	UserStore.set(users);

	if (state.codes && state.codes.length > 0) {
		CodeStore.set(state.codes);
		FiltersStore.update((c) => ({ ...c, codeColorMode: state.codeColorMode ?? false, showUncoded: state.showUncoded ?? true }));
	}

	return true;
}

export function clearState(): void {
	if (!browser) return;

	try {
		localStorage.removeItem(STORAGE_KEY);
	} catch (e) {
		console.error('Failed to clear state from localStorage:', e);
	}
}

export function getPersistedTimestamp(): number | null {
	const state = loadState();
	if (!state || state.transcript.wordArray.length === 0) return null;
	return state.savedAt;
}
