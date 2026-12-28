/**
 * File Upload Utilities
 */

export type FileStatus = 'pending' | 'processing' | 'done' | 'error';

export interface UploadedFile {
	name: string;
	type: string;
	status: FileStatus;
	error?: string;
}

const FILE_TYPE_LABELS: Record<string, string> = {
	csv: 'Transcript (CSV)',
	txt: 'Transcript (TXT)',
	mp4: 'Video (MP4)',
	srt: 'Subtitle (SRT)',
	vtt: 'Subtitle (VTT)',
	jsonl: 'AI session log',
	json: 'AI session details'
};

function getExtension(fileName: string): string {
	return fileName.toLowerCase().split('.').pop() || '';
}

function getFileTypeLabel(fileName: string): string {
	return FILE_TYPE_LABELS[getExtension(fileName)] || 'Unknown';
}

function isValidFileType(fileName: string): boolean {
	return getExtension(fileName) in FILE_TYPE_LABELS;
}

/**
 * Filters a list of files to only include supported types.
 */
export function filterValidFiles(files: File[]): File[] {
	return files.filter((f) => isValidFileType(f.name));
}

export function isSessionFile(file: File): boolean {
	return ['jsonl', 'json'].includes(getExtension(file.name));
}

const droppedPaths = new WeakMap<File, string>();

export function sessionPath(file: File): string {
	return droppedPaths.get(file) ?? (file.webkitRelativePath || file.name);
}

async function filesUnder(entry: FileSystemEntry): Promise<File[]> {
	if (entry.isFile) {
		const file = await new Promise<File>((resolve, reject) => (entry as FileSystemFileEntry).file(resolve, reject));
		droppedPaths.set(file, entry.fullPath);
		return [file];
	}
	const reader = (entry as FileSystemDirectoryEntry).createReader();
	const files: File[] = [];
	for (;;) {
		const batch = await new Promise<FileSystemEntry[]>((resolve, reject) => reader.readEntries(resolve, reject));
		if (batch.length === 0) return files;
		for (const child of batch) files.push(...(await filesUnder(child)));
	}
}

export async function collectDroppedFiles(data: DataTransfer): Promise<File[]> {
	const loose = Array.from(data.files);
	const entries = Array.from(data.items, (item) => item.webkitGetAsEntry()).filter((entry) => entry !== null);
	return entries.length > 0 ? (await Promise.all(entries.map(filesUnder))).flat() : loose;
}

/**
 * Creates initial upload file entries for tracking status.
 */
export function createUploadEntries(files: File[]): UploadedFile[] {
	return files.map((f) => ({
		name: f.name,
		type: getFileTypeLabel(f.name),
		status: 'pending' as const
	}));
}
