/**
 * Local HTML fixtures served via context.route() so tests never touch real LLM sites.
 */

const SHARED_SCRIPT = `
<script>
  window.__inputEvents = [];
  window.__beforeInputEvents = [];
  function attachEditorListeners(el) {
    if (!el) return;
    el.addEventListener('beforeinput', (e) => {
      window.__beforeInputEvents.push({
        type: e.type,
        inputType: e.inputType || '',
        data: e.data ?? null,
        isTrusted: !!e.isTrusted,
      });
    });
    el.addEventListener('input', (e) => {
      window.__inputEvents.push({
        type: e.type,
        inputType: e.inputType || '',
        data: e.data ?? null,
        isTrusted: !!e.isTrusted,
        value: el.value !== undefined ? el.value : el.textContent,
      });
    });
  }
</script>
`;

export function textareaFixtureHtml(): string {
  return `<!doctype html>
<html lang="en">
<head><meta charset="utf-8"><title>Mock ChatGPT (Textarea)</title></head>
<body style="padding: 48px; font-family: sans-serif;">
  <h1>Mock ChatGPT Textarea</h1>
  <div id="selection-sample">Select this sample prompt text for saving.</div>
  <div style="margin-top: 40px;">
    <textarea id="editor" rows="5" cols="60" placeholder="Message ChatGPT..."></textarea>
  </div>
  ${SHARED_SCRIPT}
  <script>attachEditorListeners(document.getElementById('editor'));</script>
</body>
</html>`;
}

export function contentEditableFixtureHtml(): string {
  return `<!doctype html>
<html lang="en">
<head><meta charset="utf-8"><title>Mock ChatGPT (ContentEditable)</title></head>
<body style="padding: 48px; font-family: sans-serif;">
  <h1>Mock ChatGPT ContentEditable</h1>
  <div style="margin-top: 40px;">
    <div id="editor" contenteditable="true" role="textbox"
      style="min-height: 90px; border: 1px solid #999; padding: 10px; white-space: pre-wrap;"></div>
  </div>
  ${SHARED_SCRIPT}
  <script>attachEditorListeners(document.getElementById('editor'));</script>
</body>
</html>`;
}

export function prosemirrorFixtureHtml(): string {
  return `<!doctype html>
<html lang="en">
<head><meta charset="utf-8"><title>Mock Claude (ProseMirror-like)</title></head>
<body style="padding: 48px; font-family: sans-serif;">
  <h1>Mock Claude ProseMirror</h1>
  <div style="margin-top: 40px;">
    <div id="editor" class="ProseMirror" contenteditable="true" role="textbox"
      style="min-height: 90px; border: 1px solid #999; padding: 10px; white-space: pre-wrap; white-space: break-spaces;"><p></p></div>
  </div>
  ${SHARED_SCRIPT}
  <script>
    const ed = document.getElementById('editor');
    attachEditorListeners(ed);
  </script>
</body>
</html>`;
}

export function nonLlmFixtureHtml(): string {
  return `<!doctype html>
<html lang="en">
<head><meta charset="utf-8"><title>Example Non-LLM Site</title></head>
<body style="padding: 48px; font-family: sans-serif;">
  <h1>Non-LLM Site (example.com)</h1>
  <div style="margin-top: 40px;">
    <textarea id="editor" rows="4" cols="50" placeholder="Normal input"></textarea>
  </div>
  ${SHARED_SCRIPT}
  <script>attachEditorListeners(document.getElementById('editor'));</script>
</body>
</html>`;
}
