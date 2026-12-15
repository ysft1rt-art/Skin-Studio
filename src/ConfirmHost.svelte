<script lang="ts">
  import { TriangleAlert, CircleHelp } from "@lucide/svelte";
  import { pending } from "./confirm.ts";
  let dialog: HTMLDialogElement;
  $: if (dialog) {
    if ($pending && !dialog.open) dialog.showModal();
    else if (!$pending && dialog.open) dialog.close();
  }
  function finish(ok: boolean) {
    const p = $pending;
    pending.set(undefined);
    p?.done(ok);
  }
</script>

<dialog
  class="confirm"
  bind:this={dialog}
  aria-labelledby="confirm-title"
  on:cancel|preventDefault={() => finish(false)}
  on:click={(e) => e.target === dialog && finish(false)}
>
  {#if $pending}
    <div class="head">
      <span class="icon" class:danger={$pending.danger}>
        {#if $pending.danger}<TriangleAlert size={18} />{:else}<CircleHelp
            size={18}
          />{/if}
      </span>
      <div>
        <h3 id="confirm-title">{$pending.title}</h3>
        <p>{$pending.message}</p>
      </div>
    </div>
    <div class="buttons">
      <button class="action" on:click={() => finish(false)}
        >{$pending.cancel ?? "Vazgeç"}</button
      >
      <!-- svelte-ignore a11y_autofocus -->
      <button
        class="action primary"
        class:danger={$pending.danger}
        autofocus
        on:click={() => finish(true)}>{$pending.confirm ?? "Tamam"}</button
      >
    </div>
  {/if}
</dialog>

<style>
  .confirm {
    width: min(380px, 92%);
    padding: 20px;
  }
  .head {
    display: flex;
    gap: 12px;
    align-items: flex-start;
  }
  .icon {
    flex: none;
    display: grid;
    place-items: center;
    width: 34px;
    height: 34px;
    border-radius: 10px;
    background: var(--tint);
    color: var(--accent);
  }
  .icon.danger {
    background: var(--danger-bg);
    color: var(--danger);
  }
  h3 {
    margin: 2px 0 4px;
    font-size: 15px;
  }
  p {
    margin: 0;
    font-size: 12.5px;
    line-height: 1.5;
    color: var(--text-soft);
    overflow-wrap: anywhere;
  }
  .buttons {
    display: flex;
    justify-content: flex-end;
    gap: 8px;
    margin-top: 18px;
  }
  .primary.danger {
    background: var(--danger);
  }
  .primary.danger:hover:not(:disabled) {
    background: var(--danger);
    filter: brightness(0.92);
  }
</style>
