/**
 * The editor never mutates the PDF in place: the original bytes are immutable and
 * this model is the single source of truth for every edit. Exporting applies the
 * model on top of a fresh copy of the original (see `apply.ts`).
 */

export type FieldType =
	| 'text'
	| 'checkbox'
	| 'radio'
	| 'dropdown'
	| 'optionlist'
	| 'button'
	| 'signature';

export type TextAlignment = 'left' | 'center' | 'right';

/** Rectangle in PDF user space (points, bottom-left origin, unrotated). */
export interface Rect {
	x: number;
	y: number;
	width: number;
	height: number;
}

/** Visual style of a single widget, stored per widget because PDFs may differ per option. */
export interface WidgetStyle {
	/** Border width in points. 0 means "no border". */
	borderWidth?: number;
	/** Border colour as "#rrggbb". null means the widget has no border colour. */
	borderColor?: string | null;
	/** Background fill as "#rrggbb". null means transparent. */
	backgroundColor?: string | null;
}

export interface WidgetModel extends WidgetStyle {
	id: string;
	pageIndex: number;
	rect: Rect;
	/** Radio groups only: the export value this particular widget represents. */
	option?: string;
}

export interface FieldModel {
	id: string;
	/** Name the field had in the source PDF. `undefined` for fields we created. */
	originalName?: string;
	name: string;
	type: FieldType;
	widgets: WidgetModel[];
	/** Text value, or the selected option of a radio group. */
	value?: string;
	/** Check boxes only. */
	checked?: boolean;
	/** Dropdowns and option lists (an array so multi-select survives). */
	selected?: string[];
	options?: string[];
	readOnly: boolean;
	required: boolean;
	exported: boolean;
	tooltip?: string;
	/** 0 means "automatic". */
	fontSize?: number;
	alignment?: TextAlignment;
	multiline?: boolean;
	editable?: boolean;
	multiSelect?: boolean;
	/** Buttons and signature fields can be displayed and moved, but not re-created. */
	supported: boolean;
}

export interface PageInfo {
	index: number;
	/** Visible page box in PDF user space (`page.view`), used for clamping. */
	box: Rect;
	/** Display rotation in degrees: 0, 90, 180 or 270. */
	rotation: number;
}

export interface DocState {
	pages: PageInfo[];
	fields: FieldModel[];
}

export const FIELD_TYPE_LABELS: Record<FieldType, string> = {
	text: 'Text field',
	checkbox: 'Check box',
	radio: 'Radio group',
	dropdown: 'Dropdown',
	optionlist: 'Option list',
	button: 'Button',
	signature: 'Signature'
};

export const CREATABLE_TYPES: FieldType[] = [
	'text',
	'checkbox',
	'radio',
	'dropdown',
	'optionlist'
];

export function isChoiceType(type: FieldType): boolean {
	return type === 'dropdown' || type === 'optionlist' || type === 'radio';
}

export function isLayoutOnly(type: FieldType): boolean {
	return type === 'button' || type === 'signature';
}
