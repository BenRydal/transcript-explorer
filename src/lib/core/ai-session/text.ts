const ENTITIES: Record<string, string> = { lt: '<', gt: '>', quot: '"', apos: "'", '#39': "'", amp: '&' };

const WORD = '\\p{L}\\p{N}_';
const LOCAL_ROOT = `(?:/tmp/[${WORD}.-]+/|/home/[${WORD}.-]+/|/Users/[${WORD}.-]+/)`;
const HOME_PATH = new RegExp(`${LOCAL_ROOT}[${WORD}./-]*?([${WORD}.-]+\\.[${WORD}]+)`, 'gu');
const HOME_DIR = new RegExp(`${LOCAL_ROOT}[${WORD}./-]*`, 'gu');

const SYSTEM_REMINDER = /<system-reminder>[\s\S]*?<\/system-reminder>/g;
export const TASK_NOTIFICATION_OPEN = '<task-notification>';

export function sanitizeContent(text: string): string {
	if (!text) return '';
	return text.replaceAll('\x00', '').replace(HOME_PATH, '$1').replace(HOME_DIR, '<path>').trim();
}

function tagged(tag: string, text: string): string {
	const match = new RegExp(`<${tag}>([\\s\\S]*?)</${tag}>`).exec(text);
	return match ? match[1].trim() : '';
}

function unescapeXml(text: string): string {
	return text.replace(/&(lt|gt|quot|apos|#39|amp);/g, (_, name: string) => ENTITIES[name]);
}

export function countWords(text: string): number {
	return text.split(/\s+/).filter(Boolean).length;
}

export function readTyped(typed: string): string {
	const text = typed.replace(SYSTEM_REMINDER, '');
	const name = text.trimStart().startsWith('<command-') ? tagged('command-name', text) : '';
	return name ? `${name} ${tagged('command-args', text)}` : text;
}

export interface TaskNotification {
	taskId: string;
	toolUseId: string;
	status: string;
	body: string;
}

export function parseTaskNotification(text: string): TaskNotification | null {
	if (!text || !text.trimStart().startsWith(TASK_NOTIFICATION_OPEN)) return null;
	const summary = tagged('summary', text);
	const result = tagged('result', text) || summary || text.trim();
	return {
		taskId: tagged('task-id', text),
		toolUseId: tagged('tool-use-id', text),
		status: tagged('status', text),
		body: sanitizeContent(unescapeXml(result))
	};
}
