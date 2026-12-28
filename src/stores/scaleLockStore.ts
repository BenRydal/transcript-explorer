import { writable } from 'svelte/store';
import type { Transcript } from '../models/transcript';

/**
 * Scales frozen from one dataset so others can be drawn on the same axes.
 * Visualizations read their maximums from `transcript` instead of the loaded
 * transcript, the timeline keeps `timelineEnd`, and the binned charts keep
 * the bin counts. Session-only: never persisted.
 */
export interface ScaleLock {
	/** Bumped on every lock so draw-layer caches can key on it. */
	id: number;
	label: string;
	transcript: Transcript;
	timelineEnd: number;
	/**
	 * Speakers in the locked dataset. The garden and the turn chart size
	 * against whichever has more speakers, the lock or the loaded transcript,
	 * so sizes match in pixels and stay within the slot spacing.
	 */
	speakerCount: number;
	/** Actor groups in the locked dataset; group-by-kind lanes size by it the same way. */
	groupCount: number;
	heatmapBinCount: number;
	turnLengthBinCount: number;
}

const ScaleLockStore = writable<ScaleLock | null>(null);

export default ScaleLockStore;
