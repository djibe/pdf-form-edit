import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { extractFields } from '../src/lib/pdf/extract';

const SAMPLE = fileURLToPath(new URL('../static/sample-form.pdf', import.meta.url));

describe('bundled sample form', () => {
	it('contains every editable field type, including a rotated-page field', async () => {
		const bytes = new Uint8Array(await readFile(SAMPLE));
		const result = await extractFields(bytes);
		const types = new Set(result.fields.map((field) => field.type));

		expect(types.has('text')).toBe(true);
		expect(types.has('checkbox')).toBe(true);
		expect(types.has('radio')).toBe(true);
		expect(types.has('dropdown')).toBe(true);
		expect(types.has('optionlist')).toBe(true);
		expect(types.has('button')).toBe(true);

		const rotated = result.fields.find((field) => field.name === 'rotated_note');
		expect(rotated).toBeDefined();
		expect(rotated?.widgets[0].pageIndex).toBe(1);

		const comments = result.fields.find((field) => field.name === 'comments');
		expect(comments?.multiline).toBe(true);

		const memberId = result.fields.find((field) => field.name === 'member_id');
		expect(memberId?.readOnly).toBe(true);

		const terms = result.fields.find((field) => field.name === 'accept_terms');
		expect(terms?.checked).toBe(true);
	});
});
