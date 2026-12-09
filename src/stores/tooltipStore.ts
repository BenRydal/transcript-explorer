import { writable } from 'svelte/store';
import { DEFAULT_SPEAKER_COLOR } from '$lib/constants/ui';

export interface TooltipData {
	visible: boolean;
	x: number;
	y: number;
	content: string;
	speakerColor: string;
	position: 'above' | 'below'; // Whether tooltip should appear above or below the mouse
	locked: boolean; // Keep `position` even when the tooltip would fit better on the other side
}

const initialState: TooltipData = {
	visible: false,
	x: 0,
	y: 0,
	content: '',
	speakerColor: DEFAULT_SPEAKER_COLOR,
	position: 'above',
	locked: false
};

const TooltipStore = writable<TooltipData>(initialState);

// Track if any visualization requested a tooltip this frame
let tooltipRequestedThisFrame = false;

export function showTooltip(
	x: number,
	y: number,
	content: string,
	speakerColor: string,
	canvasHeight: number,
	forcePosition?: 'above' | 'below'
) {
	// Position tooltip above if mouse is in lower 3/4 of canvas, below if in upper 1/4,
	// unless the caller pins a side (e.g. to keep the tooltip off the hovered mark).
	const position = forcePosition ?? (y < canvasHeight / 4 ? 'below' : 'above');

	tooltipRequestedThisFrame = true;
	TooltipStore.set({
		visible: true,
		x,
		y,
		content,
		speakerColor,
		position,
		locked: forcePosition !== undefined
	});
}

// Call this at the start of each draw frame to reset the flag
export function resetTooltipFrame() {
	tooltipRequestedThisFrame = false;
}

// Call this at the end of each draw frame to hide tooltip if nothing requested it
export function finalizeTooltipFrame() {
	if (tooltipRequestedThisFrame) return;
	// Rewriting an already-hidden tooltip allocated a new object and re-ran the
	// renderer on every frame the pointer was not over anything.
	TooltipStore.update((state) => (state.visible ? { ...state, visible: false } : state));
}

export default TooltipStore;
