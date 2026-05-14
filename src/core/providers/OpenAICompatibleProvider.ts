import * as vscode from 'vscode';
import { ChatRequest, ChatResponse, LlmProvider } from '../../types';

export class OpenAICompatibleProvider implements LlmProvider {
  constructor(private readonly config: vscode.WorkspaceConfiguration) {}

  async ask(input: ChatRequest): Promise<ChatResponse> {
    const apiBaseUrl = this.config.get<string>('apiBaseUrl', 'https://api.openai.com/v1');
    const apiKey = this.config.get<string>('apiKey', '');
    const model = this.config.get<string>('model', 'gpt-4o-mini');

    if (!apiKey) {
      throw new Error('repoContextChat.apiKey is empty. Set it in VS Code settings.');
    }

    const systemPrompt = [
      'You are a repository assistant inside VS Code.',
      `Active file: ${input.activeFile ?? 'unknown'}`,
      `Workspace root: ${input.workspaceRoot ?? 'unknown'}`,
      'Answer concisely and include actionable references when possible.'
    ].join('\n');

    const response = await fetch(`${apiBaseUrl}/chat/completions`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${apiKey}`
      },
      body: JSON.stringify({
        model,
        messages: [
          { role: 'system', content: systemPrompt },
          ...input.messages.map((m) => ({ role: m.role, content: m.content }))
        ]
      })
    });

    if (!response.ok) {
      const body = await response.text();
      throw new Error(`Provider request failed (${response.status}): ${body}`);
    }

    const json = (await response.json()) as {
      choices?: Array<{ message?: { content?: string } }>;
    };

    const content = json.choices?.[0]?.message?.content?.trim();
    if (!content) {
      throw new Error('Provider returned empty content.');
    }

    return { content };
  }
}
