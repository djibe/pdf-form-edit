<script lang="ts">
	let {
		busy,
		dragging,
		error,
		onpick,
		onsample
	}: {
		busy: boolean;
		dragging: boolean;
		error: string | null;
		onpick: () => void;
		onsample: () => void;
	} = $props();
</script>

<div class="dropzone-wrap" class:dragging>
	<div class="dropzone">
		<div class="dz-icon" aria-hidden="true">
			<svg viewBox="0 0 32 32" width="40" height="40">
				<rect width="32" height="32" rx="7" fill="#1d4ed8" />
				<path d="M9 7h9l5 5v13a1 1 0 0 1-1 1H9a1 1 0 0 1-1-1V8a1 1 0 0 1 1-1z" fill="#f8fafc" />
				<path d="M18 7l5 5h-5z" fill="#bfdbfe" />
				<rect x="11" y="15" width="10" height="2" rx="1" fill="#1d4ed8" />
				<rect x="11" y="20" width="7" height="2" rx="1" fill="#60a5fa" />
			</svg>
		</div>

		<h1>Edit PDF form fields</h1>
		<p class="dz-lead">
			Drop a PDF here, or choose a file. Everything runs locally in your browser — the document is
			never uploaded.
		</p>

		<div class="dz-actions">
			<button class="btn primary" onclick={onpick} disabled={busy}>
				{busy ? 'Loading…' : 'Choose PDF'}
			</button>
			<button class="btn ghost" onclick={onsample} disabled={busy}>Try a sample form</button>
		</div>

		{#if error}
			<p class="dz-error" role="alert">{error}</p>
		{/if}

		<ul class="dz-features">
			<li>Select, drag and resize every field</li>
			<li>Change values, flags, fonts and options</li>
			<li>Add or remove fields, then export</li>
		</ul>

		<p class="dz-hint">{dragging ? 'Release to open the PDF' : 'PDF files only'}</p>
	</div>
</div>

<style>
	.dropzone-wrap {
		min-height: 100vh;
		display: grid;
		place-items: center;
		padding: 2rem;
		background:
			radial-gradient(circle at 50% 0%, rgba(37, 99, 235, 0.12), transparent 55%),
			var(--bg);
	}

	.dropzone {
		width: min(34rem, 100%);
		background: var(--panel);
		border: 1.5px dashed var(--line-strong);
		border-radius: 16px;
		padding: 2.5rem 2.25rem;
		text-align: center;
		box-shadow: 0 24px 60px -40px rgba(15, 23, 42, 0.45);
		transition: border-color 120ms ease, box-shadow 120ms ease;
	}

	.dragging .dropzone {
		border-color: var(--accent);
		border-style: solid;
		box-shadow: 0 0 0 4px var(--accent-soft);
	}

	.dz-icon {
		display: inline-flex;
		margin-bottom: 1rem;
	}

	h1 {
		font-size: 1.45rem;
		letter-spacing: -0.02em;
		margin-bottom: 0.5rem;
	}

	.dz-lead {
		color: var(--text-soft);
		font-size: 0.92rem;
		line-height: 1.5;
		max-width: 27rem;
		margin: 0 auto;
	}

	.dz-actions {
		display: flex;
		gap: 0.6rem;
		justify-content: center;
		margin: 1.4rem 0 1rem;
		flex-wrap: wrap;
	}

	.dz-error {
		color: #b91c1c;
		background: #fef2f2;
		border: 1px solid #fecaca;
		border-radius: 8px;
		padding: 0.55rem 0.75rem;
		font-size: 0.82rem;
		margin-bottom: 1rem;
	}

	.dz-features {
		list-style: none;
		padding: 0;
		margin: 0 auto;
		display: grid;
		gap: 0.35rem;
		font-size: 0.82rem;
		color: var(--muted);
		text-align: left;
		max-width: 22rem;
	}

	.dz-features li::before {
		content: '✓';
		color: var(--accent);
		margin-right: 0.5rem;
		font-weight: 700;
	}

	.dz-hint {
		margin-top: 1.25rem;
		font-size: 0.72rem;
		text-transform: uppercase;
		letter-spacing: 0.08em;
		color: var(--muted);
	}
</style>
