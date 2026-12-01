import type { Rect } from './types';

/**
 * The subset of pdf.js's `PageViewport` we rely on. Keeping it structural makes
 * the conversions testable with a hand-built viewport as well as the real one.
 */
export interface ViewportLike {
	convertToViewportPoint(x: number, y: number): number[];
	convertToPdfPoint(x: number, y: number): number[];
}

/** Axis-aligned box in CSS pixels, relative to the top-left of the page canvas. */
export interface Box {
	left: number;
	top: number;
	width: number;
	height: number;
}

export const MIN_FIELD_SIZE_PT = 6;

export function normalizeRect(rect: Rect): Rect {
	const x = rect.width < 0 ? rect.x + rect.width : rect.x;
	const y = rect.height < 0 ? rect.y + rect.height : rect.y;
	return { x, y, width: Math.abs(rect.width), height: Math.abs(rect.height) };
}

/** PDF rect → CSS box. Works for any viewport rotation because both corners are mapped. */
export function pdfRectToBox(rect: Rect, viewport: ViewportLike): Box {
	const [ax, ay] = viewport.convertToViewportPoint(rect.x, rect.y);
	const [bx, by] = viewport.convertToViewportPoint(rect.x + rect.width, rect.y + rect.height);
	const left = Math.min(ax, bx);
	const top = Math.min(ay, by);
	return {
		left,
		top,
		width: Math.abs(bx - ax),
		height: Math.abs(by - ay)
	};
}

/** CSS box → PDF rect, rounded to 1/100 pt to avoid float noise in saved files. */
export function boxToPdfRect(box: Box, viewport: ViewportLike): Rect {
	const [ax, ay] = viewport.convertToPdfPoint(box.left, box.top);
	const [bx, by] = viewport.convertToPdfPoint(box.left + box.width, box.top + box.height);
	const left = Math.min(ax, bx);
	const bottom = Math.min(ay, by);
	return {
		x: round(left),
		y: round(bottom),
		width: round(Math.abs(bx - ax)),
		height: round(Math.abs(by - ay))
	};
}

/** Translate a CSS-pixel delta into a PDF-space delta (accounts for rotation and zoom). */
export function cssDeltaToPdf(
	dx: number,
	dy: number,
	viewport: ViewportLike
): { dx: number; dy: number } {
	const [ox, oy] = viewport.convertToPdfPoint(0, 0);
	const [px, py] = viewport.convertToPdfPoint(dx, dy);
	return { dx: px - ox, dy: py - oy };
}

/** Keep a rect inside `bounds`, respecting a minimum size. */
export function clampRect(rect: Rect, bounds: Rect, minSize = MIN_FIELD_SIZE_PT): Rect {
	const r = normalizeRect(rect);
	const width = Math.min(Math.max(r.width, minSize), Math.max(bounds.width, minSize));
	const height = Math.min(Math.max(r.height, minSize), Math.max(bounds.height, minSize));
	const x = Math.min(Math.max(r.x, bounds.x), bounds.x + bounds.width - width);
	const y = Math.min(Math.max(r.y, bounds.y), bounds.y + bounds.height - height);
	return { x: round(x), y: round(y), width: round(width), height: round(height) };
}

export function containsRect(outer: Rect, inner: Rect, epsilon = 0.5): boolean {
	return (
		inner.x >= outer.x - epsilon &&
		inner.y >= outer.y - epsilon &&
		inner.x + inner.width <= outer.x + outer.width + epsilon &&
		inner.y + inner.height <= outer.y + outer.height + epsilon
	);
}

function round(value: number): number {
	return Math.round(value * 100) / 100;
}
