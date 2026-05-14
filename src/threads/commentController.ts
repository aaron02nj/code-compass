import * as vscode from 'vscode';
import { ThreadStore } from './threadStore';
import { Thread } from './types';

export class CommentController implements vscode.Disposable {
  private readonly controller: vscode.CommentController;
  private readonly vsThreads = new Map<string, vscode.CommentThread>();
  private readonly threadIds = new WeakMap<vscode.CommentThread, string>();

  constructor(
    private readonly store: ThreadStore,
    private readonly onThreadCreated: (thread: Thread) => void,
    private readonly onThreadUpdated: () => void
  ) {
    this.controller = vscode.comments.createCommentController(
      'repo-context-chat-threads',
      'Repo Context Chat Threads'
    );

    this.controller.options = {
      prompt: 'Ask a question about this code...',
      placeHolder: 'What would you like to know?'
    };
  }

  restoreForUri(uri: vscode.Uri): void {
    const threads = this.store.getByUri(uri.toString());
    for (const thread of threads) {
      if (!this.vsThreads.has(thread.id)) {
        this.renderThread(thread);
      }
    }
  }

  createFromSelection(author: string): void {
    void vscode.window
      .showInputBox({
        prompt: 'Ask a question about this code',
        placeHolder: 'What would you like to know?'
      })
      .then((question) => {
        if (!question) {
          return;
        }
        this.createFromSelectionWithQuestion(author, question);
      });
  }

  createAtLine(author: string, uri: vscode.Uri, lineNumber: number): void {
    void vscode.workspace.openTextDocument(uri).then(async (document) => {
      const editor = await vscode.window.showTextDocument(document, { preview: false });
      const safeLine = Math.max(0, Math.min(lineNumber, document.lineCount - 1));
      const line = document.lineAt(safeLine);
      const range = line.range;

      editor.selection = new vscode.Selection(range.start, range.end);
      editor.revealRange(range, vscode.TextEditorRevealType.InCenterIfOutsideViewport);

      this.createFromSelection(author);
    });
  }

  createFromSelectionWithQuestion(author: string, question: string): Thread | undefined {
    const editor = vscode.window.activeTextEditor;
    if (!editor) {
      void vscode.window.showWarningMessage('Open a file and select some code first.');
      return undefined;
    }

    const selection = editor.selection;
    if (selection.isEmpty) {
      void vscode.window.showWarningMessage('Select some code first to start a thread.');
      return undefined;
    }

    const trimmed = question.trim();
    if (!trimmed) {
      void vscode.window.showWarningMessage('Enter a question first.');
      return undefined;
    }

    const selectedText = editor.document.getText(selection);

    const thread = this.store.add({
      uri: editor.document.uri.toString(),
      range: {
        startLine: selection.start.line,
        startChar: selection.start.character,
        endLine: selection.end.line,
        endChar: selection.end.character
      },
      selectedText,
      question: trimmed,
      author
    });

    this.renderThread(thread);
    this.onThreadCreated(thread);
    return thread;
  }

  replyToThread(threadId: string, body: string, author: string): void {
    const answer = this.store.addAnswer(threadId, body, author);
    if (!answer) {
      return;
    }

    const vsThread = this.vsThreads.get(threadId);
    if (vsThread) {
      vsThread.comments = [...vsThread.comments, this.makeComment(body, author)];
    }

    this.onThreadUpdated();
  }

  replyFromCommentReply(reply: vscode.CommentReply, author: string): void {
    const threadId = this.threadIds.get(reply.thread);
    const body = reply.text.trim();
    if (!threadId || !body) {
      return;
    }

    this.replyToThread(threadId, body, author);
  }

  resolveThread(threadId: string): void {
    this.store.resolve(threadId);
    const vsThread = this.vsThreads.get(threadId);
    if (vsThread) {
      vsThread.state = vscode.CommentThreadState.Resolved;
    }
    this.onThreadUpdated();
  }

  unresolveThread(threadId: string): void {
    this.store.unresolve(threadId);
    const vsThread = this.vsThreads.get(threadId);
    if (vsThread) {
      vsThread.state = vscode.CommentThreadState.Unresolved;
    }
    this.onThreadUpdated();
  }

  deleteThread(threadId: string): void {
    this.store.delete(threadId);
    const vsThread = this.vsThreads.get(threadId);
    if (vsThread) {
      vsThread.dispose();
      this.vsThreads.delete(threadId);
    }
    this.onThreadUpdated();
  }

  dispose(): void {
    this.controller.dispose();
  }

  private renderThread(thread: Thread): void {
    const uri = vscode.Uri.parse(thread.uri);
    const range = new vscode.Range(
      thread.range.startLine,
      thread.range.startChar,
      thread.range.endLine,
      thread.range.endChar
    );

    const comments: vscode.Comment[] = [
      this.makeComment(
        `**${thread.question}**\n\n*Selected: \`${thread.selectedText.slice(0, 80)}${thread.selectedText.length > 80 ? '...' : ''}\`*`,
        thread.author
      ),
      ...thread.answers.map((answer) => this.makeComment(answer.body, answer.author))
    ];

    const vsThread = this.controller.createCommentThread(uri, range, comments);
    vsThread.label = 'Thread';
    vsThread.collapsibleState = vscode.CommentThreadCollapsibleState.Expanded;
    vsThread.canReply = true;
    vsThread.contextValue = 'repoContextChatThread';
    vsThread.state = thread.resolved
      ? vscode.CommentThreadState.Resolved
      : vscode.CommentThreadState.Unresolved;
    (vsThread as vscode.CommentThread & { threadId?: string }).threadId = thread.id;

    this.vsThreads.set(thread.id, vsThread);
    this.threadIds.set(vsThread, thread.id);
  }

  private makeComment(body: string, author: string): vscode.Comment {
    return {
      author: { name: author },
      body: new vscode.MarkdownString(body),
      mode: vscode.CommentMode.Preview
    };
  }
}
