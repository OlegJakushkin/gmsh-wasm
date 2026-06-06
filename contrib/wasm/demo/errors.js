/** @typedef {{ lines: string[], lastError?: string }} GmshLog */

/** @type {GmshLog} */
export const gmshLog = { lines: [] };

export function resetGmshLog() {
  gmshLog.lines = [];
  gmshLog.lastError = undefined;
}

export function appendGmshLog(line, stream = "info") {
  const text = String(line ?? "").trimEnd();
  if (!text) return;
  gmshLog.lines.push(text);
  if (gmshLog.lines.length > 40) gmshLog.lines.shift();
  if (stream === "err" || /^error\b/i.test(text) || /^warning\b/i.test(text)) {
    gmshLog.lastError = text;
  }
}

/**
 * @param {unknown} error
 * @param {string} phase
 * @returns {string}
 */
export function formatUserError(error, phase = "Operation") {
  const gmshErr = gmshLog.lastError;
  const tail = gmshLog.lines.slice(-4).join("\n");

  if (typeof error === "number") {
    return (
      `${phase} failed inside the WebAssembly module (internal abort code ${error}).` +
      (gmshErr ? ` Gmsh reported: ${gmshErr}` : " Try a lower mesh dimension or reset mesh options.")
    );
  }

  if (error instanceof WebAssembly.RuntimeError) {
    return (
      `${phase} crashed in WebAssembly (${error.message}).` +
      (gmshErr ? ` Gmsh reported: ${gmshErr}` : " The mesh may be too large for the browser heap.")
    );
  }

  if (error instanceof Error && error.message) {
    if (/^\d+$/.test(error.message)) {
      return formatUserError(Number(error.message), phase);
    }
    let message = `${phase} failed: ${error.message}`;
    if (gmshErr && !message.includes(gmshErr)) {
      message += `\nGmsh: ${gmshErr}`;
    }
    return message;
  }

  const text = String(error ?? "Unknown error");
  if (/^\d+$/.test(text)) {
    return formatUserError(Number(text), phase);
  }

  let message = `${phase} failed: ${text}`;
  if (tail && !message.includes(tail)) {
    message += `\n\nRecent Gmsh output:\n${tail}`;
  }
  return message;
}

export function clearStats(statsEl) {
  statsEl.innerHTML = `<div class="stats-placeholder">No mesh yet.</div>`;
}

export function showStatsError(statsEl, message) {
  statsEl.innerHTML = `<div class="stats-error">${escapeHtml(message).replace(/\n/g, "<br>")}</div>`;
}

function escapeHtml(text) {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}
