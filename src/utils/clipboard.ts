/**
 * Copies text to the clipboard.
 *
 * The DevTools panel is an iframe without the clipboard-write permission, so
 * navigator.clipboard is often refused there: copy through a hidden textarea
 * first, and use navigator.clipboard only if that does not work.
 */
export async function copyText(text: string) {
  const area = document.createElement('textarea')
  area.value = text
  area.setAttribute('readonly', '')
  area.style.position = 'fixed'
  area.style.top = '0'
  area.style.opacity = '0'
  area.style.pointerEvents = 'none'
  document.body.appendChild(area)
  area.select()

  let copied = false
  try {
    copied = document.execCommand('copy')
  } catch {
    // Fall back to navigator.clipboard below
  }
  area.remove()

  if (!copied) {
    await navigator.clipboard.writeText(text)
  }
}
