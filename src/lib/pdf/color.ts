/** Pure colour helpers shared by the editor UI and the PDF read/write code. */

/** Concrete style values used when reading and writing a widget. */
export interface ResolvedWidgetStyle {
	borderWidth: number;
	borderColor: string | null;
	backgroundColor: string | null;
}

export const DEFAULT_BORDER_COLOR = '#000000';
export const DEFAULT_BACKGROUND_COLOR = '#ffffff';

export function normalizeHexColor(value: string | null | undefined): string | null {
	if (!value) return null;
	const trimmed = value.trim().toLowerCase();
	if (/^#[0-9a-f]{6}$/.test(trimmed)) return trimmed;
	if (/^#[0-9a-f]{3}$/.test(trimmed)) {
		const [r, g, b] = trimmed.slice(1).split('');
		return `#${r}${r}${g}${g}${b}${b}`;
	}
	return null;
}

/** Convert a "#rrggbb" colour to the 0..1 RGB components PDF expects. */
export function hexToComponents(hex: string): [number, number, number] {
	const normalized = normalizeHexColor(hex) ?? DEFAULT_BORDER_COLOR;
	const toUnit = (start: number) => Number.parseInt(normalized.slice(start, start + 2), 16) / 255;
	return [toUnit(1), toUnit(3), toUnit(5)];
}

function componentToByte(value: number): string {
	const clamped = Math.min(1, Math.max(0, value));
	return Math.round(clamped * 255)
		.toString(16)
		.padStart(2, '0');
}

/**
 * Convert PDF colour components to "#rrggbb". Handles the grey (1), RGB (3) and
 * CMYK (4) spaces; anything else is treated as "no colour".
 */
export function componentsToHex(components: number[] | undefined): string | null {
	if (!components || components.length === 0) return null;
	if (components.length === 1) {
		const byte = componentToByte(components[0]);
		return `#${byte}${byte}${byte}`;
	}
	if (components.length === 3) {
		return `#${components.map(componentToByte).join('')}`;
	}
	if (components.length === 4) {
		const [c, m, y, k] = components.map((value) => Math.min(1, Math.max(0, value)));
		return `#${componentToByte((1 - c) * (1 - k))}${componentToByte((1 - m) * (1 - k))}${componentToByte((1 - y) * (1 - k))}`;
	}
	return null;
}
