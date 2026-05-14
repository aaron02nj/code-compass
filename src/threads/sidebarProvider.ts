import * as fs from 'fs';
import * as path from 'path';
import * as vscode from 'vscode';
import { CommentController } from './commentController';
import { ThreadStore } from './threadStore';

export class SidebarProvider implements vscode.WebviewViewProvider {
  public static readonly viewId = 'repoContextChat.threads';

  private view?: vscode.WebviewView;

  constructor(
    private readonly extensionUri: vscode.Uri,
    private readonly store: ThreadStore,
    private readonly commentCtrl: CommentController,
    private readonly getAuthor: () => string
  ) {}

  resolveWebviewView(
    webviewView: vscode.WebviewView,
    _context: vscode.WebviewViewResolveContext,
    _token: vscode.CancellationToken
  ): void {
    this.view = webviewView;

    webviewView.webview.options = {
      enableScripts: true,
      localResourceRoots: [this.extensionUri]
    };

    webviewView.webview.html = this.getHtml();

    webviewView.webview.onDidReceiveMessage((msg) => {
      switch (msg.type) {
        case 'newThread':
          this.commentCtrl.createFromSelection(this.getAuthor());
          break;
        case 'newThreadWithQuestion':
        {
          const thread = this.commentCtrl.createFromSelectionWithQuestion(
            this.getAuthor(),
            msg.body ?? ''
          );
          if (thread) {
            this.commentCtrl.replyToThread(
              thread.id,
              this.buildMentorAnswer(thread.question, thread.selectedText),
              'Repo Mentor'
            );
          }
          this.refresh();
          break;
        }
        case 'refresh':
          this.refresh();
          break;
        case 'openChat':
          void vscode.commands.executeCommand('repoContextChat.sidebar.focus');
          break;
        case 'jumpTo': {
          const thread = this.store.get(msg.threadId);
          if (!thread) {
            break;
          }

          const uri = vscode.Uri.parse(thread.uri);
          const range = new vscode.Range(
            thread.range.startLine,
            thread.range.startChar,
            thread.range.endLine,
            thread.range.endChar
          );
          void vscode.window.showTextDocument(uri, {
            selection: range,
            preserveFocus: false
          });
          break;
        }
        case 'reply':
          this.commentCtrl.replyToThread(msg.threadId, msg.body, this.getAuthor());
          this.refresh();
          break;
        case 'resolve':
          this.commentCtrl.resolveThread(msg.threadId);
          this.refresh();
          break;
        case 'unresolve':
          this.commentCtrl.unresolveThread(msg.threadId);
          this.refresh();
          break;
        case 'delete':
          this.commentCtrl.deleteThread(msg.threadId);
          this.refresh();
          break;
      }
    });

    this.refresh();
  }

  refresh(): void {
    this.view?.webview.postMessage({
      type: 'update',
      threads: this.store.getAll()
    });
  }

  private getHtml(): string {
    const htmlPath = path.join(this.extensionUri.fsPath, 'media', 'threadSidebar.html');
    return fs.readFileSync(htmlPath, 'utf8');
  }

  private buildMentorAnswer(question: string, selectedText: string): string {
    const snippet = selectedText.replace(/\s+/g, ' ').trim();
    const preview = snippet.length > 120 ? `${snippet.slice(0, 120)}...` : snippet;

    return [
      `Here is a first-pass answer to "${question}".`,
      '',
      'This code section looks like the part you should inspect first.',
      preview ? `Selected code: ${preview}` : 'Selected code is attached to the thread.',
      '',
      'Recommended next step: trace where this value or function is called, then confirm whether the surrounding module owns the behavior you are questioning.'
    ].join('\n');
  }
}
