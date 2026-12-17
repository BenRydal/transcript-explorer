export const MAX_DASHBOARD_WORDS = 50_000;

export function canRenderDashboard(wordCount: number): boolean {
	return wordCount <= MAX_DASHBOARD_WORDS;
}

export function dashboardUnavailableReason(wordCount: number): string | null {
	if (canRenderDashboard(wordCount)) return null;
	return `This transcript has ${wordCount.toLocaleString()} words. The dashboard draws several views at once and cannot keep up past ${MAX_DASHBOARD_WORDS.toLocaleString()}; open one visualization at a time instead.`;
}
