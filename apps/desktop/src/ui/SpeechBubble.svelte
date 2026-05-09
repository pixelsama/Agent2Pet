<script lang="ts">
  let { message = null }: { message: string | null } = $props()
</script>

{#if message}
  <div class="bubble" role="status" aria-live="polite">
    {message}
  </div>
{/if}

<style>
  .bubble {
    max-width: 240px;
    padding: 10px 14px;
    border: 1px solid rgba(214, 229, 247, 0.9);
    border-radius: 18px;
    background:
      linear-gradient(180deg, rgba(255, 255, 255, 0.96), rgba(243, 249, 255, 0.94));
    box-shadow:
      0 12px 32px rgba(11, 18, 32, 0.16),
      inset 0 1px 0 rgba(255, 255, 255, 0.8);
    color: #183047;
    font: 500 13px/1.45 "Avenir Next", "PingFang SC", sans-serif;
    pointer-events: none;
    white-space: pre-wrap;
    word-break: break-word;
  }
</style>
