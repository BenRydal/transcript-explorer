/**
 * File formats accepted for a transcript of people talking, shown in the
 * upload modal. Each sample line can be `muted` to render in the secondary
 * color (SRT/VTT cue numbers and timings).
 */
export interface FileFormat {
	label: string;
	detail: string;
	sample?: { text: string; muted?: boolean }[];
	note?: string;
}

export const TALK_FILE_FORMATS: readonly FileFormat[] = [
	{
		label: 'CSV',
		detail: 'Speaker and content columns, plus start and end times if you have them',
		sample: [{ text: 'speaker, content, start, end' }, { text: 'Teacher, "Good morning", 0, 3' }, { text: 'Student, "Hi!", 3, 4' }],
		note: 'Times can be seconds, MM:SS or HH:MM:SS.'
	},
	{
		label: 'TXT',
		detail: 'One turn per line: the speaker, a colon, then what they said',
		sample: [{ text: 'Teacher: Good morning' }, { text: 'Student 1: Hi!' }, { text: "Teacher: Let's begin" }]
	},
	{
		label: 'SRT / VTT',
		detail: 'Subtitle files, with their timings',
		sample: [
			{ text: '1', muted: true },
			{ text: '00:00:01,000 --> 00:00:03,500', muted: true },
			{ text: 'Good morning class' },
			{ text: '2', muted: true },
			{ text: '00:00:04,000 --> 00:00:05,000', muted: true },
			{ text: 'Hi teacher!' }
		]
	},
	{
		label: 'MP4',
		detail: 'A video to play beside the transcript, or to transcribe here'
	}
];
