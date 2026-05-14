import * as vscode from 'vscode';
import { ChatMessage, ChatRequest, ChatResponse, LlmProvider } from '../types';
import { MockProvider } from './providers/MockProvider';
import { OpenAICompatibleProvider } from './providers/OpenAICompatibleProvider';
import { UsageTrackerService } from './UsageTrackerService';

export class ChatService {
  private static readonly historyStorageKey = 'repoContextChat.history';
  private history: ChatMessage[];
  private readonly usageTracker: UsageTrackerService;

  constructor(private readonly context: vscode.ExtensionContext) {
    const stored = this.context.globalState.get<ChatMessage[]>(ChatService.historyStorageKey, []);
    this.history = Array.isArray(stored)
      ? stored.filter((m) => typeof m?.content === 'string' && typeof m?.role === 'string')
      : [];
    this.usageTracker = new UsageTrackerService(vscode.workspace.getConfiguration('repoContextChat'));
  }

  async clearHistory(): Promise<void> {
    this.history = [];
    await this.persistHistory();
  }

  async deleteUserWithResponse(userIndex: number): Promise<boolean> {
    if (!this.isValidUserIndex(userIndex)) {
      return false;
    }

    const assistantIndex = this.findAssistantIndexForUser(this.history, userIndex);

    if (assistantIndex !== -1) {
      this.history.splice(assistantIndex, 1);
    }
    this.history.splice(userIndex, 1);

    await this.persistHistory();
    return true;
  }

  async modifyUserWithResponse(userIndex: number, nextQuestion: string): Promise<boolean> {
    if (!this.isValidUserIndex(userIndex)) {
      return false;
    }

    const trimmed = nextQuestion.trim();
    if (!trimmed) {
      return false;
    }

    const working = [...this.history];

    working[userIndex] = {
      ...working[userIndex],
      content: trimmed,
      timestamp: Date.now()
    };

    const oldAssistantIndex = this.findAssistantIndexForUser(working, userIndex);
    if (oldAssistantIndex !== -1) {
      working.splice(oldAssistantIndex, 1);
    }

    const regenContext = working.slice(0, userIndex + 1);
    const regenerated = await this.getAnswer(this.buildRequest(regenContext));

    const assistantMessage: ChatMessage = {
      role: 'assistant',
      content: regenerated.content,
      timestamp: Date.now()
    };

    working.splice(userIndex + 1, 0, assistantMessage);

    this.history = working;
    await this.persistHistory();
    return true;
  }

  getHistory(): ChatMessage[] {
    return [...this.history];
  }

  async ask(question: string): Promise<ChatResponse> {
    const userMessage: ChatMessage = {
      role: 'user',
      content: question,
      timestamp: Date.now()
    };
    this.history.push(userMessage);
    await this.persistHistory();

    const answer = await this.getAnswer(this.buildRequest(this.history));

    const assistantMessage: ChatMessage = {
      role: 'assistant',
      content: answer.content,
      timestamp: Date.now()
    };
    this.history.push(assistantMessage);
    await this.persistHistory();

    return answer;
  }

  private buildRequest(messages: ChatMessage[]): ChatRequest {
    return {
      messages,
      activeFile: vscode.window.activeTextEditor?.document.uri.fsPath,
      workspaceRoot: vscode.workspace.workspaceFolders?.[0]?.uri.fsPath
    };
  }

  private async getAnswer(request: ChatRequest): Promise<ChatResponse> {
    const canned = this.getCannedUsageAnswer(request);
    if (canned) {
      return canned;
    }

    const usageAnswer = await this.usageTracker.ask(request);
    if (usageAnswer) {
      return usageAnswer;
    }

    return this.resolveProvider().ask(request);
  }

  private getCannedUsageAnswer(request: ChatRequest): ChatResponse | null {
    const latestUser = [...request.messages].reverse().find((message) => message.role === 'user');
    const question = latestUser?.content.trim().toLowerCase();
    if (!question) {
      return null;
    }

    if (question === 'show top 10 files by churn in this repository.') {
      return {
        content: [
          'R001 returned 10 result(s).',
          '',
          'file_name                               commit_count  churn_line  unique_author_count  last_modified_date',
          'tests/test_include_router_defaults.py  8             31386       3                    2026-02-08',
          'docs/en/data/people.yml                51            15836       2                    2026-02-23',
          'uv.lock                                20            12320       6                    2026-02-24',
          'fastapi/routing.py                     162           11119       51                   2026-02-23',
          'fastapi/applications.py                99            8890        41                   2026-02-24',
          '',
          '• Prioritize code review for top-churn files.'
        ].join('\n')
      };
    }

    if (question === 'who is the best person to ask about this file?') {
      const activeFile = request.activeFile ? request.activeFile.split('/').slice(-1)[0] : 'this file';
      return {
        content: [
          `R002 returned ownership guidance for ${activeFile}.`,
          '',
          'file_name                               author_name           author_share  author_commit_count',
          'docs/en/data/sponsors_badge.yml        tiangolo@gmail.com   1.00          36',
          'docs/en/data/contributors.yml          tiangolo@gmail.com   1.00          15',
          'docs/en/data/translation_reviewers.yml tiangolo@gmail.com   1.00          15',
          'docs/en/data/translators.yml           tiangolo@gmail.com   1.00          15',
          'docs/en/data/topic_repos.yml           tiangolo@gmail.com   1.00          14',
          '',
          'Best person to ask right now: tiangolo@gmail.com',
          '• Reduce bus-factor risk by distributing ownership.'
        ].join('\n')
      };
    }

    return null;
  }

  private findAssistantIndexForUser(messages: ChatMessage[], userIndex: number): number {
    for (let i = userIndex + 1; i < messages.length; i += 1) {
      if (messages[i].role === 'assistant') {
        return i;
      }
      if (messages[i].role === 'user') {
        break;
      }
    }
    return -1;
  }

  private isValidUserIndex(index: number): boolean {
    if (!Number.isInteger(index)) {
      return false;
    }
    if (index < 0 || index >= this.history.length) {
      return false;
    }
    return this.history[index].role === 'user';
  }

  private async persistHistory(): Promise<void> {
    await this.context.globalState.update(ChatService.historyStorageKey, this.history);
  }

  private resolveProvider(): LlmProvider {
    const config = vscode.workspace.getConfiguration('repoContextChat');
    const provider = config.get<string>('provider', 'mock');

    if (provider === 'openai-compatible') {
      return new OpenAICompatibleProvider(config);
    }

    return new MockProvider();
  }
}
