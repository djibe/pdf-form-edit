import { describe, expect, it } from 'vitest';
import { createFieldModel, fieldValueSignature, previewValue } from '../src/lib/model/fields';

const RECT = { x: 0, y: 0, width: 140, height: 20 };

describe('fieldValueSignature', () => {
	it('tracks text values and treats an absent value as empty', () => {
		const field = createFieldModel('text', 0, RECT, []);
		const empty = fieldValueSignature({ ...field, value: '' });

		expect(fieldValueSignature(field)).toBe(empty);
		expect(fieldValueSignature({ ...field, value: 'Alice' })).not.toBe(empty);
	});

	it('tracks the check box state', () => {
		const field = createFieldModel('checkbox', 0, RECT, []);
		expect(fieldValueSignature({ ...field, checked: true })).not.toBe(
			fieldValueSignature({ ...field, checked: false })
		);
	});

	it('tracks the selected radio option', () => {
		const field = createFieldModel('radio', 0, RECT, []);
		expect(fieldValueSignature({ ...field, value: 'Option 1' })).not.toBe(
			fieldValueSignature({ ...field, value: undefined })
		);
	});

	it('tracks choice selections, including their order', () => {
		const field = createFieldModel('optionlist', 0, RECT, []);
		const first = fieldValueSignature({ ...field, selected: ['A', 'B'] });

		expect(fieldValueSignature({ ...field, selected: [] })).not.toBe(first);
		expect(fieldValueSignature({ ...field, selected: ['B', 'A'] })).not.toBe(first);
		expect(fieldValueSignature({ ...field, selected: ['A'] })).not.toBe(first);
	});

	it('ignores layout-only fields', () => {
		const button = createFieldModel('button', 0, RECT, []);
		expect(fieldValueSignature(button)).toBe(fieldValueSignature({ ...button }));
	});
});

describe('previewValue', () => {
	it('returns the text of a text field', () => {
		const field = createFieldModel('text', 0, RECT, []);
		expect(previewValue({ ...field, value: 'hello' }, field.widgets[0])).toEqual({
			kind: 'text',
			text: 'hello'
		});
	});

	it('marks a checked check box as active', () => {
		const field = createFieldModel('checkbox', 0, RECT, []);
		expect(previewValue({ ...field, checked: true }, field.widgets[0])).toEqual({
			kind: 'check',
			active: true
		});
		expect(previewValue({ ...field, checked: false }, field.widgets[0])).toEqual({
			kind: 'check',
			active: false
		});
	});

	it('only marks the radio widget that matches the selected option', () => {
		const field = createFieldModel('radio', 0, RECT, []);
		const widget = field.widgets[0];
		const selected = { ...field, value: 'Option 1' };

		expect(previewValue(selected, widget)).toEqual({ kind: 'dot', active: true });
		expect(previewValue(selected, { ...widget, option: 'Option 2' })).toEqual({
			kind: 'dot',
			active: false
		});
	});

	it('shows dropdown selections on one line and option lists stacked', () => {
		const dropdown = createFieldModel('dropdown', 0, RECT, []);
		const optionlist = createFieldModel('optionlist', 0, RECT, []);

		expect(previewValue({ ...dropdown, selected: ['A', 'B'] }, dropdown.widgets[0])).toEqual({
			kind: 'text',
			text: 'A, B'
		});
		expect(previewValue({ ...optionlist, selected: ['A', 'B'] }, optionlist.widgets[0])).toEqual({
			kind: 'lines',
			lines: ['A', 'B']
		});
	});

	it('draws nothing for layout-only fields', () => {
		const signature = createFieldModel('signature', 0, RECT, []);
		expect(previewValue(signature, signature.widgets[0])).toBeNull();
	});
});
