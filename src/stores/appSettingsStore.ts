import { writable } from 'svelte/store';
import type { AiTurnGrouping } from '../lib/core/ai-turn-merge';

export type { AiTurnGrouping };

export type TimingLens = 'record' | 'work' | 'floor';

export interface AppSettingsStoreType {
	// Start-only mode settings
	preserveGapsBetweenTurns: boolean;
	speechRateWordsPerSecond: number;
	// Video playback settings
	snippetDurationSeconds: number;
	// Timeline animation speed multiplier
	animationRate: number;
	timingLens: TimingLens;
	aiTurnGrouping: AiTurnGrouping;
}

export const initialAppSettings: AppSettingsStoreType = {
	preserveGapsBetweenTurns: true,
	speechRateWordsPerSecond: 3,
	snippetDurationSeconds: 2,
	animationRate: 3,
	timingLens: 'work',
	aiTurnGrouping: 'none'
};

const AppSettingsStore = writable<AppSettingsStoreType>(initialAppSettings);

export default AppSettingsStore;
