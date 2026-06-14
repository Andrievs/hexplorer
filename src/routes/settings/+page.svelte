<script lang="ts">
	import { enhance } from '$app/forms';

	let { data, form } = $props();

	// presets to choose from; '' = auto (a colour derived from the user id)
	const SWATCHES = [
		'#e0566f',
		'#e08a3c',
		'#e0c23c',
		'#6ec05a',
		'#3cc0a0',
		'#4aa3e0',
		'#7f77dd',
		'#b06ad8',
		'#d86aa8',
		'#56c0d8'
	];

	// seeded once from load data (which is static while on this page)
	// svelte-ignore state_referenced_locally
	let nickname = $state(data.nickname);
	// svelte-ignore state_referenced_locally
	let color = $state(data.color); // '' = auto
	const effectiveColor = $derived(color || data.autoColor);
</script>

<svelte:head><title>Settings — Hexplorer</title></svelte:head>

<div class="page">
	<h1>Settings</h1>

	{#if form?.error}
		<p class="error">{form.error}</p>
	{:else if form?.ok}
		<p class="ok">Saved.</p>
	{/if}

	<div class="card">
		<form method="POST" use:enhance>
			<p class="muted">Signed in as <strong>{data.username}</strong>.</p>

			<label>
				Nickname <span class="muted">(shown to others; defaults to your username)</span>
				<input name="nickname" bind:value={nickname} maxlength="32" placeholder={data.username} />
			</label>

			<span class="field-label">
				Colour
				<span class="muted">— marks your selection and presence on the map</span>
			</span>
			<div class="swatches">
				<button
					type="button"
					class="swatch auto"
					class:active={color === ''}
					onclick={() => (color = '')}
					title="Auto"
					aria-label="Automatic colour"
				>
					<span class="auto-dot" style={`background:${data.autoColor}`}></span>
				</button>
				{#each SWATCHES as c (c)}
					<button
						type="button"
						class="swatch"
						class:active={color === c}
						style={`background:${c}`}
						onclick={() => (color = c)}
						title={c}
						aria-label={`Colour ${c}`}
					></button>
				{/each}
				<input
					class="custom-color"
					type="color"
					value={effectiveColor}
					oninput={(e) => (color = e.currentTarget.value)}
					title="Custom colour"
				/>
			</div>

			<div class="preview">
				<span class="chip" style={`border-color:${effectiveColor}`}>{nickname.trim() || data.username}</span>
				<span class="muted">{color === '' ? 'auto' : effectiveColor}</span>
			</div>

			<input type="hidden" name="color" value={color} />
			<button>Save</button>
		</form>
	</div>
</div>

<style>
	.page {
		max-width: 520px;
	}

	.card {
		margin-top: 12px;
	}

	.ok {
		color: var(--ok);
	}

	.field-label {
		display: block;
		color: var(--muted);
		font-size: 14px;
		margin: 12px 0 6px;
	}

	.swatches {
		display: flex;
		flex-wrap: wrap;
		gap: 8px;
		align-items: center;
	}

	.swatch {
		width: 28px;
		height: 28px;
		border-radius: 6px;
		border: 2px solid transparent;
		padding: 0;
	}

	.swatch.active {
		border-color: var(--text);
	}

	.swatch.auto {
		background: var(--bg);
		border: 2px dashed var(--border);
		display: flex;
		align-items: center;
		justify-content: center;
	}

	.swatch.auto.active {
		border-color: var(--text);
	}

	.auto-dot {
		width: 14px;
		height: 14px;
		border-radius: 99px;
	}

	.custom-color {
		width: 36px;
		height: 30px;
		padding: 0 2px;
		background: var(--bg);
	}

	.preview {
		display: flex;
		align-items: center;
		gap: 10px;
		margin: 14px 0;
	}

	.chip {
		border: 2px solid var(--border);
		border-radius: 99px;
		padding: 2px 12px;
		font-weight: 600;
	}
</style>
