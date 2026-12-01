import { MIN_FIELD_SIZE_PT } from '../pdf/coords';
import { DEFAULT_BORDER_COLOR } from '../pdf/color';
import type { FieldModel, FieldType, Rect, TextAlignment, WidgetModel } from '../pdf/types';

export interface FieldSize {
	width: number;
	height: number;
	fontSize?: number;
	alignment?: TextAlignment;
	multiline?: boolean;
}

const DEFAULTS: Partial<Record<FieldType, FieldSize>> = {
	text: { width: 140, height: 20, fontSize: 12, alignment: 'left' },
	checkbox: { width: 14, height: 14 },
	radio: { width: 14, height: 14 },
	dropdown: { width: 140, height: 22, fontSize: 12 },
	optionlist: { width: 150, height: 48, fontSize: 12 }
};

const BASE_NAMES: Record<FieldType, string> = {
	text: 'text_field',
	checkbox: 'check_box',
	radio: 'radio_group',
	dropdown: 'dropdown',
	optionlist: 'option_list',
	button: 'button',
	signature: 'signature'
};

export function defaultSize(type: FieldType): FieldSize {
	return DEFAULTS[type] ?? { width: 120, height: 24 };
}

export function baseName(type: FieldType): string {
	return BASE_NAMES[type];
}

export function uniqueName(base: string, taken: Iterable<string>): string {
	const names = new Set(taken);
	if (!names.has(base)) return base;
	let suffix = 2;
	while (names.has(`${base}_${suffix}`)) suffix += 1;
	return `${base}_${suffix}`;
}

export function newId(): string {
	if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
		return crypto.randomUUID();
	}
	return `f_${Math.random().toString(36).slice(2)}${Date.now().toString(36)}`;
}

/** Smallest legal size enforcement for a freshly drawn rect. */
export function normalizeDrawnRect(rect: Rect): Rect {
	return {
		...rect,
		width: Math.max(rect.width, MIN_FIELD_SIZE_PT),
		height: Math.max(rect.height, MIN_FIELD_SIZE_PT)
	};
}

export function createFieldModel(
	type: FieldType,
	pageIndex: number,
	rect: Rect,
	takenNames: Iterable<string>
): FieldModel {
	const size = defaultSize(type);
	const base: FieldModel = {
		id: newId(),
		name: uniqueName(baseName(type), takenNames),
		type,
		widgets: [
			{
				id: newId(),
				pageIndex,
				rect,
				borderWidth: 0,
				borderColor: DEFAULT_BORDER_COLOR,
				backgroundColor: null
			}
		],
		readOnly: false,
		required: false,
		exported: true,
		supported: type !== 'button' && type !== 'signature'
	};

	if (size.fontSize !== undefined) base.fontSize = size.fontSize;
	if (size.alignment !== undefined) base.alignment = size.alignment;
	if (type === 'text') base.multiline = false;

	if (type === 'checkbox') base.checked = false;
	if (type === 'radio') {
		base.options = ['Option 1'];
		base.value = undefined;
		base.widgets[0].option = 'Option 1';
	}
	if (type === 'dropdown') {
		base.options = ['Option 1', 'Option 2', 'Option 3'];
		base.selected = [];
		base.editable = false;
	}
	if (type === 'optionlist') {
		base.options = ['Option 1', 'Option 2', 'Option 3'];
		base.selected = [];
		base.multiSelect = false;
	}

	return base;
}

/** Options are only kept for choice fields; the widget order defines the radio order. */
export function fieldOptions(field: FieldModel): string[] {
	if (field.type === 'radio') {
		return field.widgets.map((w) => w.option ?? '').filter(Boolean);
	}
	return field.options ?? [];
}

export function nextRadioOptionName(field: FieldModel): string {
	const existing = new Set(fieldOptions(field));
	let index = existing.size + 1;
	while (existing.has(`Option ${index}`)) index += 1;
	return `Option ${index}`;
}

/** Offset used when an option is appended to a radio group. */
export function nextRadioWidgetRect(field: FieldModel): Rect {
	const last = field.widgets[field.widgets.length - 1];
	if (!last) {
		return { x: 72, y: 720, width: 14, height: 14 };
	}
	return {
		x: last.rect.x,
		y: last.rect.y - (last.rect.height + 6),
		width: last.rect.width,
		height: last.rect.height
	};
}

export function duplicateFieldModel(field: FieldModel, takenNames: Iterable<string>): FieldModel {
	const offset = 12;
	const copy: FieldModel = {
		...field,
		id: newId(),
		name: uniqueName(`${field.name}_copy`, takenNames),
		widgets: field.widgets.map((widget) => ({
			...widget,
			id: newId(),
			rect: {
				...widget.rect,
				x: widget.rect.x + offset,
				y: widget.rect.y - offset
			}
		}))
	};
	delete copy.originalName;
	return copy;
}

export function widgetLabel(field: FieldModel, widget: WidgetModel): string {
	if (field.type === 'radio') return widget.option ?? field.name;
	return field.name;
}

export function describeValue(field: FieldModel): string {
	switch (field.type) {
		case 'checkbox':
			return field.checked ? 'checked' : 'empty';
		case 'radio':
			return field.value ?? 'no selection';
		case 'dropdown':
		case 'optionlist':
			return field.selected?.length ? field.selected.join(', ') : 'no selection';
		case 'text':
			return field.value ? field.value : 'empty';
		default:
			return '';
	}
}

/**
 * Comparable snapshot of the value the source PDF holds. The overlay compares
 * it against the current model to decide whether a live preview is needed.
 */
export function fieldValueSignature(field: FieldModel): string {
	switch (field.type) {
		case 'text':
			return `text:${field.value ?? ''}`;
		case 'checkbox':
			return `check:${field.checked ? 1 : 0}`;
		case 'radio':
			return `radio:${field.value ?? ''}`;
		case 'dropdown':
		case 'optionlist':
			return `choice:${(field.selected ?? []).join('\u001f')}`;
		default:
			return 'none';
	}
}

export interface ValuePreview {
	kind: 'text' | 'lines' | 'check' | 'dot';
	/** Single-line content for text and dropdown fields. */
	text?: string;
	/** Selected values of an option list, one per line. */
	lines?: string[];
	/** Check boxes and radio widgets only: whether the control is set. */
	active?: boolean;
}

/** What the page overlay paints inside a widget to preview its current value. */
export function previewValue(field: FieldModel, widget: WidgetModel): ValuePreview | null {
	switch (field.type) {
		case 'text':
			return { kind: 'text', text: field.value ?? '' };
		case 'checkbox':
			return { kind: 'check', active: Boolean(field.checked) };
		case 'radio':
			return { kind: 'dot', active: Boolean(widget.option) && field.value === widget.option };
		case 'dropdown':
			return { kind: 'text', text: (field.selected ?? []).join(', ') };
		case 'optionlist':
			return { kind: 'lines', lines: field.selected ?? [] };
		default:
			return null;
	}
}
