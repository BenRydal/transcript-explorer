import { get } from 'svelte/store';
import ScaleLockStore, { type ScaleLock } from '../../stores/scaleLockStore';
import TranscriptStore from '../../stores/transcriptStore';
import TranscriptTitleStore from '../../stores/transcriptTitleStore';
import UserStore from '../../stores/userStore';
import TimelineStore from '../../stores/timelineStore';
import VideoStore from '../../stores/videoStore';
import VizStore from '../../stores/vizStore';
import { nextTimelineView } from '../timeline/timeline-view';
import { groupSizes } from '../draw/actor-groups';
import { getMaxTime } from './timing-utils';
import { formatTimeAuto } from './time-utils';
import type { Transcript } from '../../models/transcript';

/**
 * What the visualizations scale to: the current selection, the whole loaded
 * transcript, or the maximums frozen from an earlier dataset.
 */
export type ScaleMode = 'visible' | 'full' | 'locked';

let nextLockId = 0;

export function scaleModeOf(scaleToVisibleData: boolean, lock: ScaleLock | null): ScaleMode {
	if (lock) return 'locked';
	return scaleToVisibleData ? 'visible' : 'full';
}

export function setScaleMode(mode: ScaleMode): void {
	if (mode === 'locked') {
		lockScales();
		return;
	}
	VizStore.update((viz) => ({ ...viz, scaleToVisibleData: mode === 'visible' }));
	if (get(ScaleLockStore)) unlockScales();
}

/**
 * Freeze the loaded transcript's scales, timeline length and bin counts.
 * Re-locking first releases the old lock, so the time axis is the loaded
 * transcript's own rather than the previous lock's.
 */
export function lockScales(): void {
	const transcript = get(TranscriptStore);
	if (transcript.wordArray.length === 0) return;
	if (get(ScaleLockStore)) unlockScales();
	const viz = get(VizStore);
	VizStore.update((current) => ({ ...current, scaleToVisibleData: false }));
	ScaleLockStore.set({
		id: ++nextLockId,
		label: get(TranscriptTitleStore) || 'current transcript',
		transcript: { ...transcript },
		timelineEnd: get(TimelineStore).endTime,
		speakerCount: get(UserStore).length,
		groupCount: groupSizes(get(UserStore)).length,
		heatmapBinCount: viz.heatmapBinCount,
		turnLengthBinCount: viz.turnLengthBinCount
	});
}

/** Drop the lock and give the timeline back the loaded transcript's own length. */
function unlockScales(): void {
	ScaleLockStore.set(null);
	const end = naturalTimelineEnd();
	TimelineStore.update((timeline) => ({
		...timeline,
		startTime: 0,
		endTime: end,
		isAnimating: false,
		...nextTimelineView(timeline, end, false)
	}));
}

/** Timeline length the loaded transcript would have without a lock (data, or a longer video). */
function naturalTimelineEnd(): number {
	const transcript = get(TranscriptStore);
	const dataEnd = getMaxTime(transcript.wordArray);
	const video = get(VideoStore);
	if (video.isLoaded && video.duration > dataEnd && transcript.timingMode !== 'untimed') return video.duration;
	return dataEnd;
}

/**
 * A warning for a transcript loaded under a lock whose axes don't fit it,
 * or null when it fits.
 */
export function lockFitWarning(lock: ScaleLock, transcript: Pick<Transcript, 'timingMode'>, dataEnd: number): string | null {
	const lockedUntimed = lock.transcript.timingMode === 'untimed';
	if (lockedUntimed !== (transcript.timingMode === 'untimed')) {
		return lockedUntimed
			? 'Scales are locked to an untimed transcript, so the time axis counts words, not seconds.'
			: 'Scales are locked to a timed transcript, so the time axis counts seconds, not words.';
	}
	if (dataEnd > lock.timelineEnd) {
		const shown = lockedUntimed ? `${Math.round(lock.timelineEnd)} words` : formatTimeAuto(lock.timelineEnd);
		return `This transcript runs past the locked time axis; only the first ${shown} are shown.`;
	}
	return null;
}
