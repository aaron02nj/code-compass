import * as vscode from 'vscode';
import { ChatService } from '../core/ChatService';
import { getWebviewHtml } from './getWebviewHtml';

export class ChatViewProvider implements vscode.WebviewViewProvider {
  public static readonly viewId = 'repoContextChat.sidebar';

  private view?: vscode.WebviewView;
  private activeEditorDisposable?: vscode.Disposable;

  constructor(
    private readonly extensionUri: vscode.Uri,
    private readonly chatService: ChatService
  ) {}

  resolveWebviewView(webviewView: vscode.WebviewView): void {
    this.view = webviewView;

    webviewView.webview.options = {
      enableScripts: true,
      localResourceRoots: [vscode.Uri.joinPath(this.extensionUri, 'media')]
    };

    webviewView.webview.html = getWebviewHtml(webviewView.webview, this.extensionUri);

    if (!this.activeEditorDisposable) {
      this.activeEditorDisposable = vscode.window.onDidChangeActiveTextEditor(() => {
        void this.postFunctions('chat.functionsChanged');
      });
    }

    webviewView.webview.onDidReceiveMessage(async (message: { type: string; value?: unknown }) => {
      if (message.type === 'chat.ready') {
        this.postMessage({ type: 'chat.history', value: this.chatService.getHistory() });
        await this.postFunctions('chat.functionsChanged');
        return;
      }

      if (message.type === 'chat.ask' && typeof message.value === 'string') {
        await this.handleAsk(message.value);
        return;
      }

      if (message.type === 'chat.getFunctions') {
        await this.postFunctions('chat.functions');
        return;
      }

      if (message.type === 'chat.openThreads') {
        await vscode.commands.executeCommand('repoContextChat.threads.focus');
        return;
      }

      if (message.type === 'chat.deleteUser' && typeof message.value === 'number') {
        await this.chatService.deleteUserWithResponse(message.value);
        this.postMessage({ type: 'chat.history', value: this.chatService.getHistory() });
        return;
      }

      if (message.type === 'chat.modifyUser' && this.isModifyPayload(message.value)) {
        this.postMessage({ type: 'chat.loading', value: true });
        try {
          await this.chatService.modifyUserWithResponse(message.value.index, message.value.content);
          this.postMessage({ type: 'chat.history', value: this.chatService.getHistory() });
        } catch (error) {
          const text = error instanceof Error ? error.message : String(error);
          this.postMessage({ type: 'chat.error', value: text });
        } finally {
          this.postMessage({ type: 'chat.loading', value: false });
        }
        return;
      }

      if (message.type === 'chat.clear') {
        await this.chatService.clearHistory();
        this.postMessage({ type: 'chat.cleared' });
      }
    });
  }

  focus(): void {
    this.view?.show?.(true);
  }

  async clearHistory(): Promise<void> {
    await this.chatService.clearHistory();
    this.postMessage({ type: 'chat.cleared' });
  }

  private async handleAsk(question: string): Promise<void> {
    this.postMessage({ type: 'chat.user', value: question });
    this.postMessage({ type: 'chat.loading', value: true });

    try {
      const response = await this.chatService.ask(question);
      this.postMessage({ type: 'chat.assistant', value: response.content });
    } catch (error) {
      const text = error instanceof Error ? error.message : String(error);
      this.postMessage({ type: 'chat.error', value: text });
    } finally {
      this.postMessage({ type: 'chat.loading', value: false });
    }
  }

  private async postFunctions(type: 'chat.functions' | 'chat.functionsChanged'): Promise<void> {
    const functions = await this.getCurrentFileFunctions();
    this.postMessage({ type, value: functions });
  }

  private async getCurrentFileFunctions(): Promise<string[]> {
    const editor = vscode.window.activeTextEditor;
    if (!editor) {
      return [];
    }

    const docUri = editor.document.uri;
    const symbols = await vscode.commands.executeCommand<vscode.DocumentSymbol[]>(
      'vscode.executeDocumentSymbolProvider',
      docUri
    );

    const functionKinds = new Set<vscode.SymbolKind>([
      vscode.SymbolKind.Function,
      vscode.SymbolKind.Method,
      vscode.SymbolKind.Constructor
    ]);

    const fromSymbols: string[] = [];
    if (symbols && symbols.length > 0) {
      const visit = (items: vscode.DocumentSymbol[]): void => {
        for (const item of items) {
          if (functionKinds.has(item.kind)) {
            fromSymbols.push(item.name);
          }
          if (item.children && item.children.length > 0) {
            visit(item.children);
          }
        }
      };
      visit(symbols);
    }

    const uniqSymbols = [...new Set(fromSymbols.map((s) => s.trim()).filter(Boolean))];
    if (uniqSymbols.length > 0) {
      return uniqSymbols;
    }

    return this.extractFunctionsFromText(editor.document.getText());
  }

  private extractFunctionsFromText(source: string): string[] {
    // Fallback parser: primarily handles Python defs when symbol provider is unavailable.
    const patterns = [
      /^\s*def\s+([A-Za-z_][A-Za-z0-9_]*)\s*\(/gm,
      /^\s*async\s+def\s+([A-Za-z_][A-Za-z0-9_]*)\s*\(/gm
    ];

    const names: string[] = [];
    for (const regex of patterns) {
      let match: RegExpExecArray | null;
      while ((match = regex.exec(source)) !== null) {
        if (match[1]) {
          names.push(match[1]);
        }
      }
    }

    return [...new Set(names)];
  }

  private isModifyPayload(value: unknown): value is { index: number; content: string } {
    if (!value || typeof value !== 'object') {
      return false;
    }
    const payload = value as Record<string, unknown>;
    return typeof payload.index === 'number' && typeof payload.content === 'string';
  }

  private postMessage(message: Record<string, unknown>): void {
    this.view?.webview.postMessage(message);
  }
}
