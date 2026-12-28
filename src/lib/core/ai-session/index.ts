import { eventsToRows } from './rows';
import { buildEvents } from './events';
import { loadSessionLog } from './session-log';
import type { AiTranscriptRow, SessionFile } from './types';

export type { AiTranscriptRow, SessionFile };

export function convertClaudeCodeSession(files: SessionFile[]): { name: string; rows: AiTranscriptRow[] } {
	const log = loadSessionLog(files);
	const rows = eventsToRows(buildEvents(log));
	if (rows.length === 0) throw new Error('The Claude Code session has no conversation to show.');
	return { name: log.name, rows };
}
