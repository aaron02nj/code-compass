import * as vscode from 'vscode';

export function getWebviewHtml(webview: vscode.Webview, extensionUri: vscode.Uri): string {
  const scriptUri = webview.asWebviewUri(vscode.Uri.joinPath(extensionUri, 'media', 'main.js'));
  const styleUri = webview.asWebviewUri(vscode.Uri.joinPath(extensionUri, 'media', 'styles.css'));
  const nonce = String(Date.now());

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src ${webview.cspSource}; script-src 'nonce-${nonce}';" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <link href="${styleUri}" rel="stylesheet" />
  <title>Repo Context Chat</title>
</head>
<body>
  <div class="layout">
    <header class="topbar">
      <div>
        <p class="eyebrow">Repository Assistant</p>
        <h1>Repo Chat</h1>
      </div>
      <div class="topbar-actions">
        <button id="open-threads-btn" class="topbar-link" type="button">Code Threads</button>
        <div class="status-wrap">
          <span class="status-dot" aria-hidden="true"></span>
          <span>Ready</span>
        </div>
      </div>
    </header>

    <section class="mode-row" aria-label="modes">
      <button id="mode-explain" class="mode-chip is-active" type="button">Explain</button>
      <button id="mode-code" class="mode-chip" type="button">Code</button>
    </section>

    <section id="explain-actions" class="prompt-row" aria-label="explain actions">
      <button class="prompt-chip" data-prompt="Summarize the entire structure.">Entire Structure</button>
      <button class="prompt-chip" data-prompt="Summarize this file.">File</button>
      <button id="function-picker-btn" class="prompt-chip" type="button">Function</button>
    </section>

    <section id="code-actions" class="prompt-row is-hidden" aria-label="code actions">
      <button class="prompt-chip" data-prompt="What files will be impacted if I modify this file?">Impacted files</button>
      <button class="prompt-chip" data-prompt="Show top 10 files by churn in this repository.">Top-churn files</button>
      <button class="prompt-chip" data-prompt="Who is the best person to ask about this file?">Owner of code</button>
    </section>

    <section id="function-selector" class="function-selector is-hidden" aria-label="function selector">
      <div class="function-search-wrap">
        <span class="function-search-icon" aria-hidden="true">⌕</span>
        <input id="function-search" class="function-search" type="text" placeholder="Search function" />
      </div>
      <div id="function-options" class="function-options"></div>
    </section>

    <div id="messages" class="messages" aria-live="polite"></div>

    <form id="chat-form" class="composer">
      <textarea id="input" rows="3" placeholder="Ask about this repository..."></textarea>
      <div class="composer-actions">
        <button id="clear-btn" type="button" class="ghost">Clear All</button>
        <button id="send-btn" type="submit">Send</button>
      </div>
    </form>

    <footer class="hint">Enter to send, Shift+Enter for newline</footer>
  </div>
  <script nonce="${nonce}" src="${scriptUri}"></script>
</body>
</html>`;
}
