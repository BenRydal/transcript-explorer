import type { IgsSketch } from '../p5/igs-sketch-instance';
import { get } from 'svelte/store';
import UserStore from '../../stores/userStore';
import VizStore from '../../stores/vizStore';
import FiltersStore from '../../stores/filtersStore';
import AppSettingsStore from '../../stores/appSettingsStore';
import UIStateStore from '../../stores/uiStateStore';
import type { ConfigStoreType } from '../../stores/configStore';
import CodeStore from '../../stores/codeStore';
import HoverStore, { type HoverState } from '../../stores/hoverStore';
import TranscriptStore from '../../stores/transcriptStore';
import TimelineStore from '../../stores/timelineStore';
import ScaleLockStore, { type ScaleLock } from '../../stores/scaleLockStore';
import type { User } from '../../models/user';
import type { Transcript } from '../../models/transcript';
import type { Timeline } from '../../models/timeline';
import { createUserMap, buildCodeColorMap } from './draw-utils';
import { getDrawTheme, type DrawTheme } from './draw-theme';

export const DRAW_STORES = [
	UserStore,
	VizStore,
	FiltersStore,
	AppSettingsStore,
	UIStateStore,
	CodeStore,
	HoverStore,
	TranscriptStore,
	TimelineStore,
	ScaleLockStore
];

export class DrawContext {
	sk: IgsSketch;
	users: User[];
	userMap: Map<string, User>;
	config: ConfigStoreType;
	codeColorMap: Map<string, string>;
	hover: HoverState;
	transcript: Transcript;
	timeline: Timeline;
	scaleLock: ScaleLock | null;
	theme: DrawTheme;

	constructor(sk: IgsSketch) {
		this.sk = sk;
		this.users = get(UserStore);
		this.userMap = createUserMap(this.users);
		// Merge the four cohesive stores into a single snapshot. The viz draw
		// classes receive this merged object as `ctx.config` and access any
		// field regardless of which store it lives in.
		this.config = {
			...get(VizStore),
			...get(FiltersStore),
			...get(AppSettingsStore),
			...get(UIStateStore)
		};
		this.scaleLock = get(ScaleLockStore);
		// A lock keeps the bin counts it was made with.
		if (this.scaleLock) {
			this.config.heatmapBinCount = this.scaleLock.heatmapBinCount;
			this.config.turnLengthBinCount = this.scaleLock.turnLengthBinCount;
		}
		this.codeColorMap = buildCodeColorMap(get(CodeStore));
		this.hover = get(HoverStore);
		this.transcript = get(TranscriptStore);
		this.timeline = get(TimelineStore);
		// Snapshot of --te-* tokens resolved off <html>. Kept fresh by the
		// MutationObserver in igsSketch.ts (see `refreshDrawTheme`).
		this.theme = getDrawTheme();
	}
}

/** The transcript whose maximums the visualizations scale to: the locked one, if scales are locked. */
export function scaleSource(ctx: Pick<DrawContext, 'transcript' | 'scaleLock'>): Transcript {
	return ctx.scaleLock?.transcript ?? ctx.transcript;
}
