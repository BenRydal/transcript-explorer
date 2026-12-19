/**
 * Transcript file formats accepted for a human conversation, shown in the upload
 * modal. `timing` says whether a format carries times, which decides whether
 * a video can play in sync with it. Each sample line can be `muted` to render
 * in the secondary color (SRT/VTT cue numbers and timings).
 */
export type FormatTiming = 'timed' | 'optional' | 'none';

export interface FileFormat {
	label: string;
	detail: string;
	timing: FormatTiming;
	sample?: { text: string; muted?: boolean }[];
	note?: string;
}

export const TIMING_LABELS: Record<FormatTiming, string> = {
	timed: 'Timed',
	optional: 'Times optional',
	none: 'No times'
};

export const TALK_FILE_FORMATS: readonly FileFormat[] = [
	{
		label: 'CSV',
		detail: 'A header row with speaker and content columns, plus start and end if you have them',
		timing: 'optional',
		sample: [{ text: 'speaker, content, start, end' }, { text: 'Teacher, "Good morning", 0, 3' }, { text: 'Student, "Hi!", 3, 4' }],
		note: 'Times can be seconds, MM:SS or HH:MM:SS.'
	},
	{
		label: 'TXT',
		detail: 'One turn per line: the speaker, a colon, then what they said',
		timing: 'none',
		sample: [{ text: 'Teacher: Good morning' }, { text: 'Student 1: Hi!' }, { text: "Teacher: Let's begin" }]
	},
	{
		label: 'SRT / VTT',
		detail: 'Subtitle files, with their timings',
		timing: 'timed',
		sample: [
			{ text: '1', muted: true },
			{ text: '00:00:01,000 --> 00:00:03,500', muted: true },
			{ text: 'Good morning class' },
			{ text: '2', muted: true },
			{ text: '00:00:04,000 --> 00:00:05,000', muted: true },
			{ text: 'Hi teacher!' }
		]
	}
];

/**
 * Qualitative code CSV formats, shown on the "Add video or codes" screen of the upload
 * modal. A code file is applied to the transcript that is already loaded.
 */
export interface CodeFormat {
	label: string;
	sample: string[];
	note?: string;
}

export const CODE_FILE_FORMATS: readonly CodeFormat[] = [
	{ label: 'Turn + Code', sample: ['code, turn', 'math reasoning, 3'] },
	{ label: 'Turn Range + Code', sample: ['code, turn_start, turn_end', 'math reasoning, 3, 4'] },
	{ label: 'Time Range + Code', sample: ['code, start, end', 'math reasoning, 10.5, 18.2'], note: 'Requires a timed transcript' },
	{ label: 'Time Range Only', sample: ['start, end', '10.5, 18.2'], note: 'Filename becomes the code name' }
];
