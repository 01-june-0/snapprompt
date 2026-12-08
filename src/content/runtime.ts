/** A content script can outlive the extension context that injected it. */
export function hasRuntimeContext(): boolean {
  try {
    return Boolean(chrome.runtime?.id);
  } catch {
    return false;
  }
}
