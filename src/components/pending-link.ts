// Keep a supplied link in the current tab across login and email verification.
// The server still validates it on preview and again on explicit activation.
const key = "silentdiff.pendingLink";

export function pendingLink() {
  try {
    return window.sessionStorage.getItem(key);
  } catch {
    return undefined;
  }
}

export function savePendingLink(url: string | null) {
  try {
    if (url) window.sessionStorage.setItem(key, url);
    else window.sessionStorage.removeItem(key);
    return true;
  } catch {
    return false;
  }
}
