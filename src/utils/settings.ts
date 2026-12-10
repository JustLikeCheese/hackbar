/**
 * On / off settings of the panel (word wrap, Merge URL, decode after load),
 * kept in localStorage. If storage is unavailable, a setting lasts for this
 * panel only.
 */
export function loadFlag(key: string, defaultValue: boolean) {
  try {
    const value = localStorage.getItem(key)
    return value === null ? defaultValue : value === 'on'
  } catch {
    return defaultValue
  }
}

export function saveFlag(key: string, value: boolean) {
  try {
    localStorage.setItem(key, value ? 'on' : 'off')
  } catch {
    // Storage unavailable: keep the setting for this panel only
  }
}
