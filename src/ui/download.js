/**
 * File-name safe version of a text: letters, digits, dash and underscore only.
 * @param {string} text
 */
export function fileSafe(text) {
  return text.replace(/[^a-z0-9_-]+/gi, '-');
}

/**
 * Hand a file to the browser's download flow.
 * @param {Blob} blob
 * @param {string} filename
 */
export function saveBlob(blob, filename) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.hidden = true;
  document.body.append(a); // some browsers ignore clicks on detached links
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}
