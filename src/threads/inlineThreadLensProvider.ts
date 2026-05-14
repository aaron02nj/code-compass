import * as vscode from 'vscode';

export class InlineThreadLensProvider implements vscode.CodeLensProvider {
  private readonly onDidChangeEmitter = new vscode.EventEmitter<void>();
  readonly onDidChangeCodeLenses = this.onDidChangeEmitter.event;

  constructor() {
    vscode.window.onDidChangeActiveTextEditor(() => this.refresh());
    vscode.window.onDidChangeTextEditorSelection(() => this.refresh());
    vscode.window.onDidChangeTextEditorVisibleRanges(() => this.refresh());
  }

  refresh(): void {
    this.onDidChangeEmitter.fire();
  }

  provideCodeLenses(document: vscode.TextDocument): vscode.CodeLens[] {
    const editor = vscode.window.activeTextEditor;
    if (!editor || editor.document.uri.toString() !== document.uri.toString()) {
      return [];
    }

    const targetLine = this.getTargetLine(editor);
    if (targetLine < 0 || targetLine >= document.lineCount) {
      return [];
    }

    const line = document.lineAt(targetLine);
    const range = new vscode.Range(targetLine, 0, targetLine, Math.max(line.text.length, 1));

    return [
      new vscode.CodeLens(range, {
        title: 'Add Thread',
        command: 'repoContextChat.newThreadAtLine',
        arguments: [document.uri, targetLine]
      })
    ];
  }

  dispose(): void {
    this.onDidChangeEmitter.dispose();
  }

  private getTargetLine(editor: vscode.TextEditor): number {
    if (!editor.selection.isEmpty) {
      return editor.selection.active.line;
    }

    for (const visibleRange of editor.visibleRanges) {
      for (let line = visibleRange.start.line; line <= visibleRange.end.line; line += 1) {
        if (!editor.document.lineAt(line).isEmptyOrWhitespace) {
          return line;
        }
      }
    }

    return 0;
  }
}
