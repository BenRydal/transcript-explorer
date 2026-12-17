import type { Timeline } from '../../models/timeline';

type TimelineView = Pick<Timeline, 'currTime' | 'leftMarker' | 'rightMarker'>;

const clamp = (value: number, low: number, high: number) => Math.min(Math.max(value, low), high);

export function nextTimelineView(timeline: Timeline, timelineEnd: number, keepView: boolean): TimelineView {
	const leftMarker = clamp(timeline.leftMarker, 0, timelineEnd);
	const rightMarker = clamp(timeline.rightMarker, 0, timelineEnd);
	if (!keepView || rightMarker <= leftMarker) return { currTime: 0, leftMarker: 0, rightMarker: timelineEnd };
	return { currTime: clamp(timeline.currTime, leftMarker, rightMarker), leftMarker, rightMarker };
}
