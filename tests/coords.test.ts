import { describe, expect, it } from 'vitest';
import {
	boxToPdfRect,
	clampRect,
	cssDeltaToPdf,
	normalizeRect,
	pdfRectToBox,
	type ViewportLike
} from '../src/lib/pdf/coords';
import type { Rect } from '../src/lib/pdf/types';

/**
 * Minimal re-implementation of pdf.js `PageViewport` transform math, used to
 * verify our conversions for every page rotation without a DOM.
 */
function makeViewport(
	viewBox: [number, number, number, number],
	scale: number,
	rotation: 0 | 90 | 180 | 270
): ViewportLike & { width: number; height: number; transform: number[] } {
	const [x1, y1, x2, y2] = viewBox;
	const rotated = rotation === 90 || rotation === 270;
	const width = (rotated ? y2 - y1 : x2 - x1) * scale;
	const height = (rotated ? x2 - x1 : y2 - y1) * scale;

	let transform: number[];
	switch (rotation) {
		case 90:
			transform = [0, scale, scale, 0, -y1 * scale, -x1 * scale];
			break;
		case 180:
			transform = [-scale, 0, 0, scale, x2 * scale, -y1 * scale];
			break;
		case 270:
			transform = [0, -scale, -scale, 0, y2 * scale, x2 * scale];
			break;
		default:
			transform = [scale, 0, 0, -scale, -x1 * scale, y2 * scale];
	}

	const apply = (x: number, y: number) => [
		transform[0] * x + transform[2] * y + transform[4],
		transform[1] * x + transform[3] * y + transform[5]
	];

	return {
		width,
		height,
		transform,
		convertToViewportPoint: (x, y) => apply(x, y),
		convertToPdfPoint: (x, y) => {
			const [a, b, c, d, e, f] = transform;
			const det = a * d - b * c;
			return [(d * (x - e) - c * (y - f)) / det, (-b * (x - e) + a * (y - f)) / det];
		}
	};
}

const VIEW_BOXES: Array<[number, number, number, number]> = [
	[0, 0, 595.28, 841.89],
	[18, 24, 612, 816] // non-zero page origin (CropBox offset)
];

describe('pdf rect <-> css box', () => {
	for (const viewBox of VIEW_BOXES) {
		for (const rotation of [0, 90, 180, 270] as const) {
			it(`round-trips at rotation ${rotation} with viewBox origin ${viewBox[0]},${viewBox[1]}`, () => {
				const viewport = makeViewport(viewBox, 1.4, rotation);
				const rect: Rect = { x: 72, y: 144, width: 180, height: 36 };

				const box = pdfRectToBox(rect, viewport);
				const back = boxToPdfRect(box, viewport);

				expect(back.x).toBeCloseTo(rect.x, 2);
				expect(back.y).toBeCloseTo(rect.y, 2);
				expect(back.width).toBeCloseTo(rect.width, 2);
				expect(back.height).toBeCloseTo(rect.height, 2);
			});
		}
	}

	it('keeps a rect inside the page when converting with a rotated viewport', () => {
		const viewport = makeViewport([0, 0, 400, 600], 2, 90);
		const box = pdfRectToBox({ x: 0, y: 0, width: 50, height: 50 }, viewport);
		expect(box.left).toBeCloseTo(0, 6);
		expect(box.top).toBeCloseTo(0, 6);
		expect(box.width).toBeCloseTo(100, 6);
		expect(box.height).toBeCloseTo(100, 6);
		expect(viewport.width).toBe(1200);
		expect(viewport.height).toBe(800);
	});

	it('normalizes inverted rectangles', () => {
		expect(normalizeRect({ x: 10, y: 20, width: -5, height: -8 })).toEqual({
			x: 5,
			y: 12,
			width: 5,
			height: 8
		});
	});
});

describe('cssDeltaToPdf', () => {
	it('maps a horizontal drag onto the PDF y axis on a 90° page', () => {
		const viewport = makeViewport([0, 0, 400, 600], 2, 90);
		const delta = cssDeltaToPdf(20, 0, viewport);
		expect(delta.dx).toBeCloseTo(0, 6);
		expect(delta.dy).toBeCloseTo(10, 6);
	});

	it('keeps the sign of a nudge on an unrotated page', () => {
		const viewport = makeViewport([0, 0, 400, 600], 2, 0);
		const up = cssDeltaToPdf(0, -20, viewport);
		expect(up.dx).toBeCloseTo(0, 6);
		expect(up.dy).toBeCloseTo(10, 6);
	});
});

describe('clampRect', () => {
	const bounds: Rect = { x: 0, y: 0, width: 600, height: 800 };

	it('pulls a field back inside the page', () => {
		expect(clampRect({ x: 580, y: 790, width: 100, height: 40 }, bounds)).toEqual({
			x: 500,
			y: 760,
			width: 100,
			height: 40
		});
	});

	it('enforces the minimum size', () => {
		const clamped = clampRect({ x: 10, y: 10, width: 0.5, height: 0.5 }, bounds);
		expect(clamped.width).toBe(6);
		expect(clamped.height).toBe(6);
	});

	it('shrinks a rect larger than the page', () => {
		const clamped = clampRect({ x: -20, y: -20, width: 900, height: 1200 }, bounds);
		expect(clamped).toEqual({ x: 0, y: 0, width: 600, height: 800 });
	});
});
