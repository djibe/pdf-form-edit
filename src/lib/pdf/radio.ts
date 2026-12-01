import type { PDFName } from 'pdf-lib';

/**
 * A radio widget's appearance state (`/AP /N` key) is not always the option
 * label: pdf-lib stores the option *index* there and keeps the labels in `/Opt`.
 * Resolve the human-readable option for a widget, falling back to the raw state
 * name for files produced by other tools.
 */
export function radioOptionFromWidget(
	onValue: PDFName | undefined,
	options: string[]
): string | undefined {
	if (!onValue) return undefined;
	const state = onValue.decodeText();
	if (!state) return undefined;
	if (/^\d+$/.test(state)) {
		const index = Number.parseInt(state, 10);
		if (index >= 0 && index < options.length) return options[index];
	}
	return state;
}
