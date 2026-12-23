/**
 * A ref for a field inside a form: calls `onReset` when that form resets.
 *
 * React resets a form after its action succeeds, and a browser field goes back
 * to its default by itself. A field of ours that keeps its value in state
 * (Select, TimePicker) holds on to it unless it listens. Left alone, the next
 * Save posts the last choice again.
 */
export function formResetRef(onReset: () => void) {
  return (field: HTMLInputElement | null) => {
    const form = field?.form
    if (!form) return
    form.addEventListener("reset", onReset)
    return () => form.removeEventListener("reset", onReset)
  }
}
