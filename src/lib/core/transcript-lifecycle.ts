import { get } from 'svelte/store';
import { nextTimelineView } from '../timeline/timeline-view';
import UserStore from '../../stores/userStore';
import TranscriptStore from '../../stores/transcriptStore';
import TimelineStore from '../../stores/timelineStore';
import EditorStore from '../../stores/editorStore';
import P5Store from '../../stores/p5Store';
import { clearState } from './persistence';
import { getMaxTime, applyTimingModeToWordArray } from './timing-utils';
import { resetVizCaches } from '../draw/viz-cache-registry';
import ScaleLockStore from '../../stores/scaleLockStore';
import { toast } from '../../stores/toastStore';
import { lockFitWarning } from './scale-lock';
import type { TranscriptCreationResult } from './transcript-factory';

/**
 * Resize the p5 canvas to fit its container, if the container has non-zero size.
 * Reads the p5 instance from P5Store.
 */
export function triggerCanvasResize() {
	const p5Instance = get(P5Store);
	if (!p5Instance) return;
	const container = document.getElementById('p5-container');
	if (container) {
		const rect = container.getBoundingClientRect();
		if (rect.width > 0 && rect.height > 0) {
			p5Instance.windowResized?.();
		}
	}
}

export function applyTranscriptResult({ transcript, users }: TranscriptCreationResult, timelineEndOverride?: number, keepView = false) {
	transcript.wordArray = applyTimingModeToWordArray(transcript.wordArray, transcript.timingMode);
	const maxTime = getMaxTime(transcript.wordArray);
	transcript.totalTimeInSeconds = maxTime;

	// Free draw-layer caches (GPU buffer + memos keyed on the old wordArray)
	// before the store writes so the next frame starts clean.
	resetVizCaches();

	UserStore.set(users);
	TranscriptStore.set(transcript);

	// Locked scales keep the locked time axis, whatever this transcript's length.
	const lock = get(ScaleLockStore);
	const timelineEnd = lock?.timelineEnd ?? timelineEndOverride ?? maxTime;
	const warning = lock && !keepView ? lockFitWarning(lock, transcript, maxTime) : null;
	if (warning) toast.warning(warning);
	TimelineStore.update((timeline) => ({
		...timeline,
		startTime: 0,
		endTime: timelineEnd,
		isAnimating: false,
		...nextTimelineView(timeline, timelineEnd, keepView)
	}));

	requestAnimationFrame(() => {
		triggerCanvasResize();
		const p5Instance = get(P5Store);
		p5Instance?.fillAllData?.();
	});
}

export function openEditor() {
	EditorStore.update((state) => ({
		...state,
		config: { ...state.config, isVisible: true }
	}));
}

export function handleDiscard() {
	clearState();
	resetVizCaches();
}
