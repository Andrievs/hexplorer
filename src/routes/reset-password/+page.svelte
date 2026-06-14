<script lang="ts">
	import { enhance } from '$app/forms';

	let { data, form } = $props();
</script>

<svelte:head><title>Set a new password — Hexplorer</title></svelte:head>

<div class="page auth">
	<div class="card">
		<h1>Set a new password</h1>
		{#if data.valid}
			{#if form?.error}
				<p class="error">{form.error}</p>
			{/if}
			<form method="POST" use:enhance>
				<input type="hidden" name="token" value={data.token} />
				<label>
					New password (at least 8 characters)
					<input type="password" name="password" required autocomplete="new-password" />
				</label>
				<button>Update password</button>
			</form>
		{:else}
			<p class="error">This reset link is invalid or has expired.</p>
			<p class="muted"><a href="/forgot-password">Request a new link</a></p>
		{/if}
		<p class="muted"><a href="/login">Back to log in</a></p>
	</div>
</div>

<style>
	.auth {
		max-width: 380px;
		padding-top: 10vh;
	}

	h1 {
		margin-top: 0;
	}
</style>
