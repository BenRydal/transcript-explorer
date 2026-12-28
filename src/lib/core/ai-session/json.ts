export type JsonValue = null | boolean | number | string | JsonValue[] | { [key: string]: JsonValue };
export type JsonObject = { [key: string]: JsonValue };

export function isObject(value: unknown): value is JsonObject {
	return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export function asObject(value: unknown): JsonObject {
	return isObject(value) ? value : {};
}

export function asString(value: unknown): string {
	return typeof value === 'string' ? value : '';
}

export function parseJsonLines(text: string): JsonValue[] {
	const values: JsonValue[] = [];
	for (const line of text.split(/\r\n|\r|\n/)) {
		const trimmed = line.trim();
		if (!trimmed) continue;
		try {
			values.push(JSON.parse(trimmed) as JsonValue);
		} catch {
			continue;
		}
	}
	return values;
}

export function asText(value: JsonValue | undefined): string {
	if (value === undefined || value === null) return '';
	return typeof value === 'string' ? value : spacedJson(value);
}

export function spacedJson(value: JsonValue): string {
	if (Array.isArray(value)) return `[${value.map(spacedJson).join(', ')}]`;
	if (!isObject(value)) return JSON.stringify(value);
	return `{${Object.entries(value)
		.map(([key, item]) => `${JSON.stringify(key)}: ${spacedJson(item)}`)
		.join(', ')}}`;
}
