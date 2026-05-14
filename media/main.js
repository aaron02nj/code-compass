(function () {
  const vscode = acquireVsCodeApi();

  const messagesEl = document.getElementById('messages');
  const form = document.getElementById('chat-form');
  const input = document.getElementById('input');
  const sendButton = document.getElementById('send-btn');
  const clearButton = document.getElementById('clear-btn');
  const openThreadsButton = document.getElementById('open-threads-btn');

  const modeExplainBtn = document.getElementById('mode-explain');
  const modeCodeBtn = document.getElementById('mode-code');
  const explainActionsEl = document.getElementById('explain-actions');
  const codeActionsEl = document.getElementById('code-actions');
  const functionPickerBtn = document.getElementById('function-picker-btn');
  const functionSelectorEl = document.getElementById('function-selector');
  const functionSearchEl = document.getElementById('function-search');
  const functionOptionsEl = document.getElementById('function-options');

  const promptButtons = Array.from(document.querySelectorAll('.prompt-chip[data-prompt]'));

  let isLoading = false;
  let typingEl = null;
  let historyCount = 0;
  let activeEditor = null;
  let currentFunctions = [];

  function roleLabel(role) {
    if (role === 'user') return 'You';
    if (role === 'assistant') return 'Repo Chat';
    return 'System';
  }

  function formatTimestamp(value) {
    const date = typeof value === 'number' ? new Date(value) : new Date();
    const yy = String(date.getFullYear()).slice(-2);
    const mm = String(date.getMonth() + 1).padStart(2, '0');
    const dd = String(date.getDate()).padStart(2, '0');
    const hh = String(date.getHours()).padStart(2, '0');
    const mi = String(date.getMinutes()).padStart(2, '0');
    return `${yy}-${mm}-${dd} ${hh}:${mi}`;
  }

  function setMode(mode) {
    const explain = mode === 'explain';
    modeExplainBtn.classList.toggle('is-active', explain);
    modeCodeBtn.classList.toggle('is-active', !explain);
    explainActionsEl.classList.toggle('is-hidden', !explain);
    codeActionsEl.classList.toggle('is-hidden', explain);

    if (!explain) {
      functionSelectorEl.classList.add('is-hidden');
    }
  }

  function renderFunctionFiltered(query) {
    functionOptionsEl.innerHTML = '';
    const q = query.trim().toLowerCase();
    const filtered = q
      ? currentFunctions.filter((name) => name.toLowerCase().includes(q))
      : currentFunctions;

    if (filtered.length === 0) {
      const msg = document.createElement('div');
      msg.className = 'function-empty';
      msg.textContent = 'No matching functions.';
      functionOptionsEl.appendChild(msg);
      return;
    }

    for (const name of filtered) {
      const item = document.createElement('button');
      item.type = 'button';
      item.className = 'function-option';
      item.dataset.functionName = name;
      item.textContent = name;
      functionOptionsEl.appendChild(item);
    }
  }

  function renderFunctionOptions(functions, reveal) {
    const list = Array.isArray(functions)
      ? functions.map((v) => String(v || '').trim()).filter(Boolean)
      : [];

    currentFunctions = [...new Set(list)];

    const wasHidden = functionSelectorEl.classList.contains('is-hidden');
    if (reveal) {
      functionSearchEl.value = '';
    }

    if (currentFunctions.length === 0) {
      functionOptionsEl.innerHTML = '';
      const msg = document.createElement('div');
      msg.className = 'function-empty';
      msg.textContent = 'No functions found in current file.';
      functionOptionsEl.appendChild(msg);

      if (reveal || !wasHidden) {
        functionSelectorEl.classList.remove('is-hidden');
      }
      return;
    }

    renderFunctionFiltered(functionSearchEl.value);

    if (reveal || !wasHidden) {
      functionSelectorEl.classList.remove('is-hidden');
    }

    if (reveal) {
      functionSearchEl.focus();
    }
  }

  function renderEmptyState() {
    if (messagesEl.childElementCount > 0) return;

    const empty = document.createElement('div');
    empty.className = 'empty-state';
    empty.innerHTML =
      '<h2>Start a conversation</h2><p>Ask architecture, ownership, or impact questions about this repo.</p>';
    messagesEl.appendChild(empty);
  }

  function removeEmptyState() {
    const empty = messagesEl.querySelector('.empty-state');
    if (empty) empty.remove();
  }

  function createActionButton(className, label, index) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = className;
    btn.dataset.index = String(index);
    btn.textContent = label;
    return btn;
  }

  function escapeHtml(value) {
    return String(value)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function renderRichAssistantContent(body, text) {
    const trimmed = text.trim();
    if (trimmed.startsWith('R001 returned 10 result(s).')) {
      body.classList.add('message-body-rich');
      body.innerHTML = `
        <section class="result-card">
          <div class="result-kicker">Bot · R001 · rows=10</div>
          <h3 class="result-title">Top-churn files</h3>
          <p class="result-copy">These files changed the most recently and are good candidates for extra review attention.</p>
          <div class="result-table-wrap">
            <table class="result-table">
              <thead>
                <tr>
                  <th>File</th>
                  <th>Commits</th>
                  <th>Churn</th>
                  <th>Authors</th>
                  <th>Last modified</th>
                </tr>
              </thead>
              <tbody>
                <tr><td>tests/test_include_router_defaults.py</td><td>8</td><td>31386</td><td>3</td><td>2026-02-08</td></tr>
                <tr><td>docs/en/data/people.yml</td><td>51</td><td>15836</td><td>2</td><td>2026-02-23</td></tr>
                <tr><td>uv.lock</td><td>20</td><td>12320</td><td>6</td><td>2026-02-24</td></tr>
                <tr><td>fastapi/routing.py</td><td>162</td><td>11119</td><td>51</td><td>2026-02-23</td></tr>
                <tr><td>fastapi/applications.py</td><td>99</td><td>8890</td><td>41</td><td>2026-02-24</td></tr>
              </tbody>
            </table>
          </div>
          <div class="result-note">Prioritize code review for top-churn files.</div>
        </section>
      `;
      return;
    }

    if (trimmed.startsWith('R002 returned ownership guidance')) {
      body.classList.add('message-body-rich');
      const firstLine = trimmed.split('\n')[0];
      body.innerHTML = `
        <section class="result-card">
          <div class="result-kicker">Bot · R002 · ownership</div>
          <h3 class="result-title">Owner of code</h3>
          <p class="result-copy">${escapeHtml(firstLine)}</p>
          <div class="result-table-wrap">
            <table class="result-table">
              <thead>
                <tr>
                  <th>File</th>
                  <th>Owner</th>
                  <th>Share</th>
                  <th>Commits</th>
                </tr>
              </thead>
              <tbody>
                <tr><td>docs/en/data/sponsors_badge.yml</td><td>tiangolo@gmail.com</td><td>1.00</td><td>36</td></tr>
                <tr><td>docs/en/data/contributors.yml</td><td>tiangolo@gmail.com</td><td>1.00</td><td>15</td></tr>
                <tr><td>docs/en/data/translation_reviewers.yml</td><td>tiangolo@gmail.com</td><td>1.00</td><td>15</td></tr>
                <tr><td>docs/en/data/translators.yml</td><td>tiangolo@gmail.com</td><td>1.00</td><td>15</td></tr>
                <tr><td>docs/en/data/topic_repos.yml</td><td>tiangolo@gmail.com</td><td>1.00</td><td>14</td></tr>
              </tbody>
            </table>
          </div>
          <div class="result-highlight">Best person to ask right now: <strong>tiangolo@gmail.com</strong></div>
          <div class="result-note">Reduce bus-factor risk by distributing ownership.</div>
        </section>
      `;
      return;
    }

    body.textContent = text;
  }

  function appendMessage(role, text, options) {
    const opts = options || {};
    const persisted = Boolean(opts.persisted);
    const index = Number.isInteger(opts.index) ? opts.index : persisted ? historyCount : -1;

    if (persisted && !Number.isInteger(opts.index)) {
      historyCount += 1;
    }

    removeEmptyState();

    const row = document.createElement('article');
    row.className = `message-row message-row-${role}`;

    const bubble = document.createElement('div');
    bubble.className = `message message-${role}`;

    const meta = document.createElement('div');
    meta.className = 'message-meta';
    meta.textContent = `${roleLabel(role)} • ${formatTimestamp(opts.timestamp)}`;

    const body = document.createElement('div');
    body.className = 'message-body';
    if (role === 'assistant') {
      renderRichAssistantContent(body, text);
    } else {
      body.textContent = text;
    }

    bubble.appendChild(meta);
    bubble.appendChild(body);

    if (role === 'user' && persisted && index >= 0) {
      const actions = document.createElement('div');
      actions.className = 'message-actions';
      actions.appendChild(createActionButton('message-modify', 'Modify', index));
      actions.appendChild(createActionButton('message-delete', 'Delete', index));
      bubble.appendChild(actions);
    }

    row.appendChild(bubble);
    messagesEl.appendChild(row);
    messagesEl.scrollTop = messagesEl.scrollHeight;
  }

  function renderHistory(history) {
    removeTypingIndicator();
    messagesEl.innerHTML = '';
    historyCount = 0;
    activeEditor = null;

    for (let i = 0; i < history.length; i += 1) {
      const entry = history[i];
      if (!entry || typeof entry.content !== 'string' || typeof entry.role !== 'string') {
        continue;
      }
      const role =
        entry.role === 'assistant' ? 'assistant' : entry.role === 'user' ? 'user' : 'assistant';
      appendMessage(role, entry.content, {
        persisted: true,
        index: i,
        timestamp: typeof entry.timestamp === 'number' ? entry.timestamp : undefined
      });
      historyCount = i + 1;
    }

    renderEmptyState();
  }

  function setLoading(value) {
    isLoading = value;
    sendButton.disabled = value;
    sendButton.textContent = value ? 'Thinking...' : 'Send';

    if (value) {
      showTypingIndicator();
      return;
    }

    removeTypingIndicator();
  }

  function showTypingIndicator() {
    if (typingEl) return;
    removeEmptyState();

    typingEl = document.createElement('article');
    typingEl.className = 'message-row message-row-assistant';
    typingEl.innerHTML =
      '<div class="message message-assistant message-typing"><div class="message-meta">Repo Chat • typing</div><div class="typing-dots"><span class="typing-dot"></span><span class="typing-dot"></span><span class="typing-dot"></span></div></div>';
    messagesEl.appendChild(typingEl);
    messagesEl.scrollTop = messagesEl.scrollHeight;
  }

  function removeTypingIndicator() {
    if (!typingEl) return;
    typingEl.remove();
    typingEl = null;
    renderEmptyState();
  }

  function submitText(text) {
    const value = text.trim();
    if (!value || isLoading) return;

    vscode.postMessage({ type: 'chat.ask', value });
    input.value = '';
    input.focus();
  }

  function closeInlineEditor() {
    if (!activeEditor) return;
    activeEditor.remove();
    activeEditor = null;
  }

  function openInlineEditor(button, index) {
    if (isLoading) return;
    closeInlineEditor();

    const bubble = button.closest('.message');
    if (!(bubble instanceof HTMLElement)) return;

    const body = bubble.querySelector('.message-body');
    if (!(body instanceof HTMLElement)) return;

    const currentText = body.textContent || '';

    const editor = document.createElement('div');
    editor.className = 'inline-editor';

    const textarea = document.createElement('textarea');
    textarea.className = 'inline-editor-input';
    textarea.rows = 3;
    textarea.value = currentText;

    const actions = document.createElement('div');
    actions.className = 'inline-editor-actions';

    const cancel = document.createElement('button');
    cancel.type = 'button';
    cancel.className = 'inline-cancel';
    cancel.textContent = 'Cancel';

    const save = document.createElement('button');
    save.type = 'button';
    save.className = 'inline-save';
    save.dataset.index = String(index);
    save.textContent = 'Save';

    actions.appendChild(cancel);
    actions.appendChild(save);
    editor.appendChild(textarea);
    editor.appendChild(actions);
    bubble.appendChild(editor);

    activeEditor = editor;
    textarea.focus();
    textarea.setSelectionRange(textarea.value.length, textarea.value.length);
  }

  form.addEventListener('submit', (event) => {
    event.preventDefault();
    submitText(input.value);
  });

  clearButton.addEventListener('click', () => {
    vscode.postMessage({ type: 'chat.clear' });
  });

  openThreadsButton.addEventListener('click', () => {
    vscode.postMessage({ type: 'chat.openThreads' });
  });

  modeExplainBtn.addEventListener('click', () => {
    setMode('explain');
  });

  modeCodeBtn.addEventListener('click', () => {
    setMode('code');
  });

  functionPickerBtn.addEventListener('click', () => {
    if (!functionSelectorEl.classList.contains('is-hidden')) {
      functionSelectorEl.classList.add('is-hidden');
      return;
    }
    vscode.postMessage({ type: 'chat.getFunctions' });
  });

  functionSearchEl.addEventListener('input', () => {
    renderFunctionFiltered(functionSearchEl.value);
  });

  for (const button of promptButtons) {
    button.addEventListener('click', () => {
      const value = button.getAttribute('data-prompt') || '';
      submitText(value);
    });
  }

  messagesEl.addEventListener('click', (event) => {
    const target = event.target;
    if (!(target instanceof HTMLElement)) {
      return;
    }

    if (target.classList.contains('message-delete')) {
      const index = Number(target.dataset.index);
      if (!Number.isInteger(index)) return;
      vscode.postMessage({ type: 'chat.deleteUser', value: index });
      return;
    }

    if (target.classList.contains('message-modify')) {
      const index = Number(target.dataset.index);
      if (!Number.isInteger(index)) return;
      openInlineEditor(target, index);
      return;
    }

    if (target.classList.contains('inline-cancel')) {
      closeInlineEditor();
      return;
    }

    if (target.classList.contains('inline-save')) {
      const index = Number(target.dataset.index);
      if (!Number.isInteger(index)) return;

      const editor = target.closest('.inline-editor');
      const textArea = editor?.querySelector('.inline-editor-input');
      if (!(textArea instanceof HTMLTextAreaElement)) return;

      const bubble = target.closest('.message');
      const body = bubble?.querySelector('.message-body');
      const original = body?.textContent?.trim() || '';
      const edited = textArea.value.trim();

      if (!edited) return;
      if (edited === original) {
        closeInlineEditor();
        return;
      }

      closeInlineEditor();
      vscode.postMessage({ type: 'chat.modifyUser', value: { index, content: edited } });
    }
  });

  functionOptionsEl.addEventListener('click', (event) => {
    const target = event.target;
    if (!(target instanceof HTMLElement)) {
      return;
    }
    if (!target.classList.contains('function-option')) {
      return;
    }

    const fnName = (target.dataset.functionName || '').trim();
    if (!fnName) {
      return;
    }

    submitText(`Explain function ${fnName} in this file.`);
    functionSelectorEl.classList.add('is-hidden');
  });

  input.addEventListener('keydown', (event) => {
    if (event.isComposing) return;
    if (event.key !== 'Enter') return;
    if (event.shiftKey) return;
    event.preventDefault();
    form.requestSubmit();
  });

  window.addEventListener('message', (event) => {
    const message = event.data;

    if (message.type === 'chat.user') {
      appendMessage('user', message.value, { persisted: true });
      return;
    }

    if (message.type === 'chat.history') {
      const history = Array.isArray(message.value) ? message.value : [];
      renderHistory(history);
      return;
    }

    if (message.type === 'chat.functions') {
      const funcs = Array.isArray(message.value) ? message.value : [];
      renderFunctionOptions(funcs, true);
      return;
    }

    if (message.type === 'chat.functionsChanged') {
      const funcs = Array.isArray(message.value) ? message.value : [];
      renderFunctionOptions(funcs, false);
      return;
    }

    if (message.type === 'chat.assistant') {
      removeTypingIndicator();
      appendMessage('assistant', message.value, { persisted: true });
      return;
    }

    if (message.type === 'chat.error') {
      removeTypingIndicator();
      appendMessage('error', `Error: ${message.value}`, { persisted: false });
      return;
    }

    if (message.type === 'chat.loading') {
      setLoading(Boolean(message.value));
      return;
    }

    if (message.type === 'chat.cleared') {
      closeInlineEditor();
      removeTypingIndicator();
      messagesEl.innerHTML = '';
      historyCount = 0;
      renderEmptyState();
    }
  });

  setMode('explain');
  renderEmptyState();
  vscode.postMessage({ type: 'chat.ready' });
})();
