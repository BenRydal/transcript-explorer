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
	/** Speakers in the locked dataset; the garden sizes flowers by it. */
	speakerCount: number;
	/** Actor groups in the locked dataset; the turn chart's group lanes size by it. */
	groupCount: number;
	heatmapBinCount: number;
	turnLengthBinCount: number;
}

const ScaleLockStore = writable<ScaleLock | null>(null);

export default ScaleLockStore;
