import { PDFName, PDFWidgetAnnotation } from 'pdf-lib';
import {
	componentsToHex,
	hexToComponents,
	normalizeHexColor,
	type ResolvedWidgetStyle
} from './color';
import type { WidgetModel } from './types';

/** Read the border/background stored in a widget's /BS and /MK dictionaries. */
export function readWidgetStyle(widget: PDFWidgetAnnotation): ResolvedWidgetStyle {
	const borderStyle = widget.getBorderStyle();
	// A missing /BS means "no border"; a /BS without /W defaults to 1pt per spec.
	const rawWidth = borderStyle ? (borderStyle.W()?.asNumber() ?? 1) : 0;
	const characteristics = widget.getAppearanceCharacteristics();
	return {
		borderWidth: Math.round(rawWidth * 100) / 100,
		borderColor: componentsToHex(characteristics?.getBorderColor()),
		backgroundColor: componentsToHex(characteristics?.getBackgroundColor())
	};
}

/** Resolve the style carried by the editor model to concrete values. */
export function modelWidgetStyle(widget: WidgetModel): ResolvedWidgetStyle {
	return {
		borderWidth: Math.round((widget.borderWidth ?? 0) * 100) / 100,
		borderColor: normalizeHexColor(widget.borderColor),
		backgroundColor: normalizeHexColor(widget.backgroundColor)
	};
}

export function sameWidgetStyle(a: ResolvedWidgetStyle, b: ResolvedWidgetStyle): boolean {
	return (
		Math.abs(a.borderWidth - b.borderWidth) < 0.01 &&
		a.borderColor === b.borderColor &&
		a.backgroundColor === b.backgroundColor
	);
}

/**
 * Write the style to a widget, touching only /BS /W and /MK /BC /BG. Existing
 * border patterns (/BS /S) and captions/rotations in /MK are preserved.
 */
export function writeWidgetStyle(widget: PDFWidgetAnnotation, style: ResolvedWidgetStyle): void {
	const borderStyle = widget.getOrCreateBorderStyle();
	borderStyle.setWidth(style.borderWidth);

	const hasAppearance =
		style.borderColor !== null ||
		style.backgroundColor !== null ||
		widget.getAppearanceCharacteristics() !== undefined;
	if (!hasAppearance) return;

	const characteristics = widget.getOrCreateAppearanceCharacteristics();
	if (style.borderColor) characteristics.setBorderColor(hexToComponents(style.borderColor));
	else characteristics.dict.delete(PDFName.of('BC'));
	if (style.backgroundColor) characteristics.setBackgroundColor(hexToComponents(style.backgroundColor));
	else characteristics.dict.delete(PDFName.of('BG'));
}
