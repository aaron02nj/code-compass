import { ChatRequest, ChatResponse, LlmProvider } from '../../types';

export class MockProvider implements LlmProvider {
  async ask(input: ChatRequest): Promise<ChatResponse> {
    const latestUser = [...input.messages].reverse().find((m) => m.role === 'user');
    const active = input.activeFile ? `\n- Active file: ${input.activeFile}` : '';
    return {
      content: [
        'Mock provider response',
        '',
        `You asked: "${latestUser?.content ?? '(empty)'}"`,
        active,
        '',
        'Next: switch provider to openai-compatible in settings and connect a real backend.'
      ].join('\n')
    };
  }
}
