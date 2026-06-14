<script lang="ts">
	import { enhance } from '$app/forms';

	let { form } = $props();
</script>

<svelte:head><title>Forgot password — Hexplorer</title></svelte:head>

<div class="page auth">
	<div class="card">
		<h1>Reset password</h1>
		{#if form?.sent}
			<p class="ok">
				If that account exists and has an email on file, a reset link is on its way. The link is
				valid for one hour.
			</p>
		{:else}
			<p class="muted">
				Enter your username or email. We'll send a reset link to the email on your account.
			</p>
			<form method="POST" use:enhance>
				<label>
					Username or email
					<input name="identifier" required autocomplete="username" />
				</label>
				<button>Send reset link</button>
			</form>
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

	.ok {
		color: var(--ok);
	}
</style>
