import { describe, expect, it } from 'vitest';
import {
	createFieldModel,
	duplicateFieldModel,
	nextRadioOptionName,
	nextRadioWidgetRect,
	uniqueName
} from '../src/lib/model/fields';

describe('uniqueName', () => {
	it('keeps a free name untouched', () => {
		expect(uniqueName('email', ['name', 'phone'])).toBe('email');
	});

	it('appends the first free numeric suffix', () => {
		expect(uniqueName('email', ['email', 'email_2'])).toBe('email_3');
	});
});

describe('createFieldModel', () => {
	it('creates a text field with sensible defaults', () => {
		const field = createFieldModel('text', 0, { x: 10, y: 20, width: 140, height: 20 }, []);
		expect(field.type).toBe('text');
		expect(field.name).toBe('text_field');
		expect(field.fontSize).toBe(12);
		expect(field.alignment).toBe('left');
		expect(field.multiline).toBe(false);
		expect(field.supported).toBe(true);
		expect(field.originalName).toBeUndefined();
		expect(field.widgets).toHaveLength(1);
		expect(field.widgets[0].rect).toEqual({ x: 10, y: 20, width: 140, height: 20 });
		expect(field.widgets[0].borderWidth).toBe(0);
		expect(field.widgets[0].borderColor).toBe('#000000');
		expect(field.widgets[0].backgroundColor).toBeNull();
	});

	it('creates a radio group with one option widget', () => {
		const field = createFieldModel('radio', 1, { x: 0, y: 0, width: 14, height: 14 }, []);
		expect(field.options).toEqual(['Option 1']);
		expect(field.widgets[0].option).toBe('Option 1');
		expect(field.widgets[0].pageIndex).toBe(1);
	});

	it('avoids colliding with existing names', () => {
		const field = createFieldModel('checkbox', 0, { x: 0, y: 0, width: 14, height: 14 }, [
			'check_box'
		]);
		expect(field.name).toBe('check_box_2');
	});

	it('marks buttons and signatures as unsupported for creation', () => {
		expect(createFieldModel('button', 0, { x: 0, y: 0, width: 10, height: 10 }, []).supported).toBe(
			false
		);
		expect(
			createFieldModel('signature', 0, { x: 0, y: 0, width: 10, height: 10 }, []).supported
		).toBe(false);
	});
});

describe('duplicateFieldModel', () => {
	it('offsets widgets, regenerates ids and drops the original name', () => {
		const source = createFieldModel('text', 0, { x: 10, y: 10, width: 100, height: 20 }, []);
		source.originalName = 'existing';
		const copy = duplicateFieldModel(source, [source.name]);

		expect(copy.id).not.toBe(source.id);
		expect(copy.originalName).toBeUndefined();
		expect(copy.name).toBe('text_field_copy');
		expect(copy.widgets[0].id).not.toBe(source.widgets[0].id);
		expect(copy.widgets[0].rect.x).toBe(source.widgets[0].rect.x + 12);
		expect(copy.widgets[0].rect.y).toBe(source.widgets[0].rect.y - 12);
	});
});

describe('radio helpers', () => {
	it('suggests the next free option name', () => {
		const field = createFieldModel('radio', 0, { x: 0, y: 0, width: 14, height: 14 }, []);
		expect(nextRadioOptionName(field)).toBe('Option 2');
	});

	it('stacks new option widgets below the last one', () => {
		const field = createFieldModel('radio', 0, { x: 40, y: 100, width: 14, height: 14 }, []);
		expect(nextRadioWidgetRect(field)).toEqual({ x: 40, y: 80, width: 14, height: 14 });
	});
});
