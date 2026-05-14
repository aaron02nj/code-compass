import * as vscode from 'vscode';
import { ChatViewProvider } from './chat/ChatViewProvider';
import { ChatService } from './core/ChatService';
import { CommentController } from './threads/commentController';
import { InlineThreadLensProvider } from './threads/inlineThreadLensProvider';
import { SidebarProvider as ThreadSidebarProvider } from './threads/sidebarProvider';
import { ThreadStore } from './threads/threadStore';

export function activate(context: vscode.ExtensionContext): void {
  const chatService = new ChatService(context);
  const provider = new ChatViewProvider(context.extensionUri, chatService);
  const threadStore = new ThreadStore(context.workspaceState);

  const getThreadAuthor = (): string => {
    const configured = vscode.workspace.getConfiguration('repoContextChat').get<string>('threadAuthor');
    if (configured && configured.trim()) {
      return configured.trim();
    }
    return process.env.USERNAME || process.env.USER || 'Anonymous';
  };

  let threadSidebar!: ThreadSidebarProvider;
  const commentController = new CommentController(
    threadStore,
    () => threadSidebar.refresh(),
    () => threadSidebar.refresh()
  );
  threadSidebar = new ThreadSidebarProvider(
    context.extensionUri,
    threadStore,
    commentController,
    getThreadAuthor
  );
  const inlineThreadLensProvider = new InlineThreadLensProvider();

  context.subscriptions.push(
    vscode.window.registerWebviewViewProvider(ChatViewProvider.viewId, provider)
  );
  context.subscriptions.push(
    vscode.window.registerWebviewViewProvider(ThreadSidebarProvider.viewId, threadSidebar)
  );
  context.subscriptions.push(
    vscode.languages.registerCodeLensProvider({ scheme: 'file' }, inlineThreadLensProvider)
  );

  context.subscriptions.push(
    vscode.commands.registerCommand('repoContextChat.openChat', () => {
      provider.focus();
    })
  );

  context.subscriptions.push(
    vscode.commands.registerCommand('repoContextChat.clearHistory', async () => {
      await provider.clearHistory();
      vscode.window.showInformationMessage('Repo Chat history cleared.');
    })
  );

  context.subscriptions.push(
    vscode.commands.registerCommand('repoContextChat.newThread', () => {
      commentController.createFromSelection(getThreadAuthor());
    })
  );
  context.subscriptions.push(
    vscode.commands.registerCommand('repoContextChat.newThreadAtLine', (uri: vscode.Uri, line: number) => {
      commentController.createAtLine(getThreadAuthor(), uri, line);
    })
  );
  context.subscriptions.push(
    vscode.commands.registerCommand('repoContextChat.submitThreadReply', (reply: vscode.CommentReply) => {
      commentController.replyFromCommentReply(reply, getThreadAuthor());
      threadSidebar.refresh();
    })
  );
  context.subscriptions.push(
    vscode.commands.registerCommand('repoContextChat.openThreads', () => {
      void vscode.commands.executeCommand('repoContextChat.threads.focus');
    })
  );

  for (const editor of vscode.window.visibleTextEditors) {
    commentController.restoreForUri(editor.document.uri);
  }

  context.subscriptions.push(
    vscode.workspace.onDidOpenTextDocument((doc) => {
      commentController.restoreForUri(doc.uri);
    })
  );

  context.subscriptions.push(commentController);
  context.subscriptions.push(inlineThreadLensProvider);
}

export function deactivate(): void {}
