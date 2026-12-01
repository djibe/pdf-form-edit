<script lang="ts">
	import {
		FIELD_TYPE_LABELS,
		isChoiceType,
		type FieldModel,
		type TextAlignment,
		type WidgetStyle
	} from '#lib/pdf/types';
	import type { Editor } from '#lib/model/editor.svelte';
	import { fieldOptions } from '#lib/model/fields';
	import { clampRect } from '#lib/pdf/coords';
	import {
		DEFAULT_BACKGROUND_COLOR,
		DEFAULT_BORDER_COLOR,
		normalizeHexColor
	} from '#lib/pdf/color';

	let { editor }: { editor: Editor } = $props();

	const ALIGNMENTS: TextAlignment[] = ['left', 'center', 'right'];

	const field = $derived(editor.selectedField);
	const widget = $derived(editor.selectedWidget);
	const styleWidget = $derived(widget ?? field?.widgets[0] ?? null);
	const style = $derived({
		borderWidth: styleWidget?.borderWidth ?? 0,
		borderColor: normalizeHexColor(styleWidget?.borderColor) ?? DEFAULT_BORDER_COLOR,
		backgroundColor: normalizeHexColor(styleWidget?.backgroundColor)
	});
	const styleMixed = $derived.by(() => {
		if (!field || field.widgets.length < 2) return false;
		const first = field.widgets[0];
		return field.widgets.some(
			(item) =>
				(item.borderWidth ?? 0) !== (first.borderWidth ?? 0) ||
				normalizeHexColor(item.borderColor) !== normalizeHexColor(first.borderColor) ||
				normalizeHexColor(item.backgroundColor) !== normalizeHexColor(first.backgroundColor)
		);
	});

	let nameDraft = $state('');
	let optionDraft = $state('');

	$effect(() => {
		nameDraft = field?.name ?? '';
	});

	function update(patch: Partial<FieldModel>) {
		const current = editor.selectedField;
		if (!current) return;
		const key = Object.keys(patch).join(',');
		editor.updateField(current.id, patch, `prop:${current.id}:${key}`);
	}

	function updateStyle(patch: WidgetStyle) {
		const current = editor.selectedField;
		if (!current) return;
		editor.updateWidgetStyle(current.id, patch);
	}

	function setBackgroundEnabled(enabled: boolean) {
		updateStyle({ backgroundColor: enabled ? DEFAULT_BACKGROUND_COLOR : null });
	}

	function commitName() {
		const current = editor.selectedField;
		if (!current) return;
		editor.setName(current.id, nameDraft);
	}

	function setGeom(key: 'x' | 'y' | 'width' | 'height', value: number) {
		const current = editor.selectedField;
		const target = editor.selectedWidget;
		if (!current || !target || !Number.isFinite(value)) return;
		const rect = { ...target.rect, [key]: value };
		editor.moveWidget(
			current.id,
			target.id,
			clampRect(rect, editor.pageBounds(target.pageIndex)),
			`geom:${target.id}:${key}`
		);
	}

	function nudgeGeom(key: 'x' | 'y' | 'width' | 'height', delta: number) {
		const target = editor.selectedWidget;
		if (!target) return;
		setGeom(key, Math.round((target.rect[key] + delta) * 100) / 100);
	}

	function addOption() {
		const current = editor.selectedField;
		if (!current) return;
		const value = optionDraft.trim() || editor.suggestOptionName(current.id);
		editor.addOption(current.id, value);
		optionDraft = '';
	}

	function onMultiSelect(event: Event) {
		const select = event.currentTarget as HTMLSelectElement;
		update({ selected: Array.from(select.selectedOptions, (option) => option.value) });
	}

	function rounded(value: number): number {
		return Math.round(value * 100) / 100;
	}
</script>

<aside class="inspector">
	{#if field}
		<div class="inspector-head">
			<span class="type-chip" data-type={field.type}>{FIELD_TYPE_LABELS[field.type]}</span>
			<span class="page-chip">
				Page {(widget?.pageIndex ?? field.widgets[0]?.pageIndex ?? 0) + 1}
			</span>
		</div>

		<div class="head-actions">
			<button class="btn small" onclick={() => editor.duplicateField(field.id)}>Duplicate</button>
			<button class="btn small danger" onclick={() => editor.removeField(field.id)}>Delete field</button>
		</div>

		<section class="panel">
			<label class="field-label" for="field-name">Name</label>
			<input
				id="field-name"
				class="input"
				bind:value={nameDraft}
				onblur={commitName}
				onkeydown={(event) => {
					if (event.key === 'Enter') event.currentTarget.blur();
				}}
				spellcheck="false"
			/>
			{#if !field.originalName}
				<p class="hint">New field — created on export.</p>
			{/if}

			<label class="field-label" for="field-tooltip">Tooltip</label>
			<input
				id="field-tooltip"
				class="input"
				value={field.tooltip ?? ''}
				placeholder="Shown on hover in a viewer"
				oninput={(event) =>
					update({
						tooltip: event.currentTarget.value || undefined
					})}
			/>

			<div class="checks">
				<label class="check">
					<input
						type="checkbox"
						checked={field.required}
						onchange={(event) => update({ required: event.currentTarget.checked })}
					/>
					Required
				</label>
				<label class="check">
					<input
						type="checkbox"
						checked={field.readOnly}
						onchange={(event) => update({ readOnly: event.currentTarget.checked })}
					/>
					Read-only
				</label>
				<label class="check">
					<input
						type="checkbox"
						checked={field.exported}
						onchange={(event) => update({ exported: event.currentTarget.checked })}
					/>
					Include in export
				</label>
			</div>
		</section>

		{#if widget}
			<section class="panel">
				<h3>Position &amp; size <span class="muted">points</span></h3>
				<div class="grid-2">
					<label class="num">
						<span>X</span>
						<input
							type="number"
							step="0.5"
							value={rounded(widget.rect.x)}
							onchange={(event) => setGeom('x', event.currentTarget.valueAsNumber)}
						/>
					</label>
					<label class="num">
						<span>Y</span>
						<input
							type="number"
							step="0.5"
							value={rounded(widget.rect.y)}
							onchange={(event) => setGeom('y', event.currentTarget.valueAsNumber)}
						/>
					</label>
					<label class="num">
						<span>Width</span>
						<input
							type="number"
							step="0.5"
							min="6"
							value={rounded(widget.rect.width)}
							onchange={(event) => setGeom('width', event.currentTarget.valueAsNumber)}
						/>
					</label>
					<label class="num">
						<span>Height</span>
						<input
							type="number"
							step="0.5"
							min="6"
							value={rounded(widget.rect.height)}
							onchange={(event) => setGeom('height', event.currentTarget.valueAsNumber)}
						/>
					</label>
				</div>
				<div class="nudges">
					<button class="btn tiny" onclick={() => nudgeGeom('x', -1)} title="Left 1pt">←</button>
					<button class="btn tiny" onclick={() => nudgeGeom('x', 1)} title="Right 1pt">→</button>
					<button class="btn tiny" onclick={() => nudgeGeom('y', -1)} title="Down 1pt">↓</button>
					<button class="btn tiny" onclick={() => nudgeGeom('y', 1)} title="Up 1pt">↑</button>
				</div>
				{#if field.type === 'radio' && field.widgets.length > 1}
					<p class="hint">This is one option of the radio group "{field.name}".</p>
				{/if}
			</section>
		{/if}

		<section class="panel">
			<h3>Appearance</h3>

			{#if field.type === 'text'}
				<label class="field-label" for="field-value">Default value</label>
				{#if field.multiline}
					<textarea
						id="field-value"
						class="input"
						rows="3"
						value={field.value ?? ''}
						oninput={(event) => update({ value: event.currentTarget.value })}
					></textarea>
				{:else}
					<input
						id="field-value"
						class="input"
						value={field.value ?? ''}
						oninput={(event) => update({ value: event.currentTarget.value })}
					/>
				{/if}

				<div class="row">
					<label class="num small">
						<span>Font size</span>
						<input
							type="number"
							min="0"
							step="0.5"
							value={field.fontSize ?? 0}
							onchange={(event) => update({ fontSize: event.currentTarget.valueAsNumber })}
						/>
					</label>
					<div class="segmented" role="group" aria-label="Text alignment">
						{#each ALIGNMENTS as alignment (alignment)}
							<button
								class="seg"
								class:active={field.alignment === alignment}
								title="Align {alignment}"
								onclick={() => update({ alignment })}
							>
								{alignment === 'left' ? '⯇' : alignment === 'center' ? '≡' : '⯈'}
							</button>
						{/each}
					</div>
				</div>
				<label class="check">
					<input
						type="checkbox"
						checked={field.multiline}
						onchange={(event) => update({ multiline: event.currentTarget.checked })}
					/>
					Multi-line
				</label>
				<p class="hint">Font size 0 means automatic sizing.</p>
			{:else if field.type === 'checkbox'}
				<label class="check big">
					<input
						type="checkbox"
						checked={field.checked}
						onchange={(event) => update({ checked: event.currentTarget.checked })}
					/>
					Checked by default
				</label>
			{:else if field.type === 'radio'}
				<label class="field-label" for="field-value">Selected option</label>
				<select
					id="field-value"
					class="input"
					value={field.value ?? ''}
					onchange={(event) => update({ value: event.currentTarget.value || undefined })}
				>
					<option value="">No selection</option>
					{#each fieldOptions(field) as option (option)}
						<option value={option}>{option}</option>
					{/each}
				</select>
			{:else if field.type === 'dropdown' || field.type === 'optionlist'}
				<label class="field-label" for="field-value">Selected value</label>
				{#if field.multiSelect}
					<select
						id="field-value"
						class="input"
						multiple
						size={Math.min(6, Math.max(2, (field.options ?? []).length))}
						value={field.selected ?? []}
						onchange={onMultiSelect}
					>
						{#each field.options ?? [] as option (option)}
							<option value={option}>{option}</option>
						{/each}
					</select>
				{:else}
					<select
						id="field-value"
						class="input"
						value={field.selected?.[0] ?? ''}
						onchange={(event) =>
							update({ selected: event.currentTarget.value ? [event.currentTarget.value] : [] })}
					>
						<option value="">No selection</option>
						{#each field.options ?? [] as option (option)}
							<option value={option}>{option}</option>
						{/each}
					</select>
				{/if}

				<div class="row">
					<label class="num small">
						<span>Font size</span>
						<input
							type="number"
							min="0"
							step="0.5"
							value={field.fontSize ?? 0}
							onchange={(event) => update({ fontSize: event.currentTarget.valueAsNumber })}
						/>
					</label>
				</div>
				<label class="check">
					<input
						type="checkbox"
						checked={field.multiSelect}
						onchange={(event) => update({ multiSelect: event.currentTarget.checked })}
					/>
					Allow multiple selections
				</label>
				{#if field.type === 'dropdown'}
					<label class="check">
						<input
							type="checkbox"
							checked={field.editable}
							onchange={(event) => update({ editable: event.currentTarget.checked })}
						/>
						Editable (combo box)
					</label>
				{/if}
			{:else}
				<p class="notice">
					{field.type === 'signature' ? 'Signature' : 'Button'} fields keep their original
					appearance. You can move, resize, rename or remove them, but their type-specific
					settings cannot be edited.
				</p>
			{/if}
		</section>

		{#if field.supported}
			<section class="panel">
				<h3>Border &amp; background</h3>
				<div class="row">
					<label class="num small">
						<span>Border width</span>
						<input
							type="number"
							min="0"
							max="24"
							step="0.5"
							value={style.borderWidth}
							onchange={(event) =>
								updateStyle({
									borderWidth: Math.min(
										24,
										Math.max(0, event.currentTarget.valueAsNumber || 0)
									)
								})}
						/>
					</label>
					<label class="color-field">
						<span>Border color</span>
						<input
							class="color"
							type="color"
							value={style.borderColor}
							disabled={style.borderWidth <= 0}
							oninput={(event) => updateStyle({ borderColor: event.currentTarget.value })}
						/>
					</label>
				</div>

				<div class="row background-row">
					<label class="check">
						<input
							type="checkbox"
							checked={style.backgroundColor !== null}
							onchange={(event) => setBackgroundEnabled(event.currentTarget.checked)}
						/>
						Fill background
					</label>
					<input
						class="color"
						type="color"
						aria-label="Background color"
						value={style.backgroundColor ?? DEFAULT_BACKGROUND_COLOR}
						disabled={style.backgroundColor === null}
						oninput={(event) => updateStyle({ backgroundColor: event.currentTarget.value })}
					/>
				</div>

				{#if styleMixed}
					<p class="hint">
						This field's widgets currently use different styles. Changes here apply to all of them.
					</p>
				{/if}
				<p class="hint">Written on export; the page overlay previews the result.</p>
			</section>
		{/if}

		{#if isChoiceType(field.type)}
			<section class="panel">
				<h3>Options <span class="muted">{fieldOptions(field).length}</span></h3>
				<div class="option-list">
					{#each fieldOptions(field) as option (option)}
						<div class="option-row">
							{#if field.type === 'radio'}
								<span class="option-name">{option}</span>
							{:else}
								<input
									class="input compact"
									value={option}
									onchange={(event) => editor.renameOption(field.id, option, event.currentTarget.value)}
								/>
							{/if}
							<button
								class="btn tiny danger"
								title="Remove option"
								disabled={fieldOptions(field).length <= 1}
								onclick={() => editor.removeOption(field.id, option)}
							>
								✕
							</button>
						</div>
					{/each}
				</div>
				<div class="option-add">
					<input
						class="input compact"
						placeholder={editor.suggestOptionName(field.id)}
						bind:value={optionDraft}
						onkeydown={(event) => {
							if (event.key === 'Enter') addOption();
						}}
					/>
					<button class="btn small" onclick={addOption}>Add</button>
				</div>
				{#if field.type === 'radio'}
					<p class="hint">Each option is its own widget: drag it on the page to reposition it.</p>
				{/if}
			</section>
		{/if}

		<p class="hint footer-hint">
			Changes stay in the browser and are written when you export — value edits preview live on the
			page, other content keeps the PDF's saved appearance. Exporting rewrites the form definition,
			so existing digital signatures will no longer be valid.
		</p>
	{:else}
		<div class="inspector-head">
			<h2>Document</h2>
		</div>
		<p class="muted">
			{editor.doc.pages.length} page{editor.doc.pages.length === 1 ? '' : 's'} ·
			{editor.fieldCount} field{editor.fieldCount === 1 ? '' : 's'}
		</p>

		{#if editor.fieldCount === 0}
			<p class="empty-note">
				This PDF has no form fields. Use <strong>+ Add field</strong> to draw one on a page.
			</p>
		{:else}
			<p class="hint">Select a field on the page, or from the list below.</p>
		{/if}

		<div class="field-list">
			{#each editor.doc.fields as item (item.id)}
				<button
					class="field-row"
					class:unsupported={!item.supported}
					onclick={() => editor.select(item.id, item.widgets[0]?.id ?? null)}
				>
					<span class="type-dot" data-type={item.type}></span>
					<span class="field-row-name">{item.name}</span>
					<span class="field-row-type">{FIELD_TYPE_LABELS[item.type]}</span>
				</button>
			{/each}
		</div>

		<p class="hint footer-hint">
			Shortcuts: <kbd>Ctrl</kbd>+<kbd>Z</kbd> undo · <kbd>Del</kbd> remove ·
			<kbd>Arrows</kbd> nudge · <kbd>Esc</kbd> deselect
		</p>
	{/if}
</aside>

<style>
	.inspector-head {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 0.5rem;
		margin-bottom: 0.75rem;
	}

	.head-actions {
		display: flex;
		gap: 0.4rem;
		margin-bottom: 0.9rem;
	}

	.panel {
		padding: 0.85rem 0;
		border-top: 1px solid var(--line);
	}

	.panel:first-of-type {
		border-top: none;
		padding-top: 0;
	}

	.panel h3 {
		font-size: 0.78rem;
		text-transform: uppercase;
		letter-spacing: 0.06em;
		color: var(--muted);
		margin-bottom: 0.6rem;
		display: flex;
		justify-content: space-between;
	}

	.grid-2 {
		display: grid;
		grid-template-columns: 1fr 1fr;
		gap: 0.5rem;
	}

	.num {
		display: flex;
		flex-direction: column;
		gap: 0.2rem;
		font-size: 0.72rem;
		color: var(--muted);
	}

	.num input {
		width: 100%;
		border: 1px solid var(--line);
		border-radius: 6px;
		padding: 0.35rem 0.45rem;
		font: inherit;
		color: var(--text);
		background: var(--panel);
	}

	.num.small input {
		max-width: 5.5rem;
	}

	.color-field {
		display: flex;
		flex-direction: column;
		gap: 0.2rem;
		font-size: 0.72rem;
		color: var(--muted);
		flex: 1;
		min-width: 0;
	}

	.color {
		width: 100%;
		height: 2.05rem;
		padding: 2px;
		border: 1px solid var(--line-strong);
		border-radius: 6px;
		background: var(--panel);
		cursor: pointer;
	}

	.color:disabled {
		opacity: 0.4;
		cursor: not-allowed;
	}

	.background-row {
		align-items: center;
		justify-content: flex-start;
		gap: 0.75rem;
	}

	.background-row .color {
		width: 3rem;
		height: 1.9rem;
		flex: none;
	}

	.nudges {
		display: flex;
		gap: 0.3rem;
		margin-top: 0.5rem;
	}

	.row {
		display: flex;
		align-items: flex-end;
		justify-content: space-between;
		gap: 0.75rem;
		margin-top: 0.6rem;
	}

	.segmented {
		display: flex;
		border: 1px solid var(--line);
		border-radius: 6px;
		overflow: hidden;
	}

	.seg {
		border: none;
		background: var(--panel);
		padding: 0.35rem 0.55rem;
		cursor: pointer;
		color: var(--muted);
	}

	.seg.active {
		background: var(--accent-soft);
		color: var(--accent-strong);
	}

	.checks {
		display: flex;
		flex-direction: column;
		gap: 0.35rem;
		margin-top: 0.75rem;
	}

	.option-list {
		display: flex;
		flex-direction: column;
		gap: 0.35rem;
		max-height: 13rem;
		overflow: auto;
	}

	.option-row {
		display: flex;
		align-items: center;
		gap: 0.35rem;
	}

	.option-name {
		flex: 1;
		font-size: 0.83rem;
		padding: 0.3rem 0.45rem;
		background: var(--surface);
		border-radius: 6px;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}

	.option-add {
		display: flex;
		gap: 0.35rem;
		margin-top: 0.5rem;
	}

	.field-list {
		display: flex;
		flex-direction: column;
		gap: 0.2rem;
		margin-top: 0.75rem;
	}

	.field-row {
		display: flex;
		align-items: center;
		gap: 0.5rem;
		padding: 0.45rem 0.5rem;
		border: 1px solid transparent;
		border-radius: 7px;
		background: transparent;
		cursor: pointer;
		text-align: left;
		font: inherit;
	}

	.field-row:hover {
		background: var(--surface);
		border-color: var(--line);
	}

	.field-row-name {
		flex: 1;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}

	.field-row-type {
		font-size: 0.7rem;
		color: var(--muted);
	}

	.type-dot {
		width: 8px;
		height: 8px;
		border-radius: 50%;
		background: var(--accent);
		flex: none;
	}

	.type-dot[data-type='checkbox'],
	.type-dot[data-type='radio'] {
		background: #0d9488;
	}

	.type-dot[data-type='dropdown'],
	.type-dot[data-type='optionlist'] {
		background: #b45309;
	}

	.type-dot[data-type='signature'],
	.type-dot[data-type='button'] {
		background: var(--muted);
	}

	.footer-hint {
		margin-top: 1rem;
		padding-top: 0.75rem;
		border-top: 1px solid var(--line);
	}

	.empty-note {
		font-size: 0.85rem;
		color: var(--text-soft);
		background: var(--surface);
		border: 1px dashed var(--line-strong);
		border-radius: 8px;
		padding: 0.75rem;
		margin-top: 0.75rem;
	}
</style>
