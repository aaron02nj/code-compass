import * as path from 'path';
import * as vscode from 'vscode';
import { ChatRequest, ChatResponse } from '../types';

interface UsageApiResponse {
  rule_id: string;
  summary: string;
  evidence: Array<Record<string, unknown>>;
  actions: string[];
  row_count: number;
}

export class UsageTrackerService {
  constructor(private readonly config: vscode.WorkspaceConfiguration) {}

  shouldHandle(question: string): boolean {
    if (!this.config.get<boolean>('enableUsageRouting', true)) {
      return false;
    }

    const text = question.toLowerCase();
    return [
      'churn',
      'owner',
      'ownership',
      'import',
      'impact',
      'dependency',
      'imported by',
      'top churn',
      'who owns',
      'who last touched',
      'what files will be impacted',
      'which files import',
      'which files are impacted'
    ].some((token) => text.includes(token));
  }

  async ask(input: ChatRequest): Promise<ChatResponse | null> {
    const question = [...input.messages].reverse().find((message) => message.role === 'user')?.content?.trim();
    if (!question || !this.shouldHandle(question)) {
      return null;
    }

    const backendUrl = this.config.get<string>('usageBackendUrl', 'http://127.0.0.1:8000');
    const repo = this.config.get<string>('usageRepo', 'fastapi/fastapi');
    const filePath = this.resolveActiveFilePath(input.activeFile, input.workspaceRoot);
    const payload = this.buildPayload(question, repo, filePath);

    try {
      const response = await fetch(`${backendUrl.replace(/\/$/, '')}/api/questions`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json'
        },
        body: JSON.stringify(payload)
      });

      if (!response.ok) {
        const body = await response.text();
        throw new Error(`OSS Tracker backend failed (${response.status}): ${body}`);
      }

      const json = (await response.json()) as UsageApiResponse;
      return {
        content: this.formatResponse(json, filePath)
      };
    } catch (error) {
      const detail = error instanceof Error ? error.message : String(error);
      return {
        content: [
          'Usage insights backend is not available.',
          '',
          `Tried: ${backendUrl}/api/questions`,
          `Question: ${question}`,
          filePath ? `Active file: ${filePath}` : '',
          '',
          detail
        ]
          .filter(Boolean)
          .join('\n')
      };
    }
  }

  private resolveActiveFilePath(activeFile?: string, workspaceRoot?: string): string | undefined {
    if (!activeFile) {
      return undefined;
    }
    if (workspaceRoot && activeFile.startsWith(workspaceRoot)) {
      return path.relative(workspaceRoot, activeFile).replace(/\\/g, '/');
    }
    return activeFile.replace(/\\/g, '/');
  }

  private buildPayload(question: string, repo: string, filePath?: string): Record<string, unknown> {
    const text = question.toLowerCase();
    const params: Record<string, unknown> = {};
    let normalizedQuestion = question;
    let ruleId: string | undefined;

    if (text.includes('this file') && filePath) {
      normalizedQuestion = question.replace(/this file/gi, filePath);
      params.file_path = filePath;
    }

    if (text.includes('owner') || text.includes('who last touched') || text.includes('who owns')) {
      ruleId = 'R002';
    } else if (text.includes('churn') || text.includes('top churn')) {
      ruleId = 'R001';
      params.limit = 10;
    } else if (text.includes('impacted') || text.includes('which files import')) {
      ruleId = 'R012';
      if (filePath) {
        params.file_path = filePath;
      }
    } else if (text.includes('imported by this file') || text.includes('files imported by')) {
      ruleId = 'R011';
      if (filePath) {
        params.file_path = filePath;
      }
    }

    return {
      repo,
      question: normalizedQuestion,
      rule_id: ruleId,
      params
    };
  }

  private formatResponse(result: UsageApiResponse, filePath?: string): string {
    const lines = [
      `Usage insight (${result.rule_id})`,
      '',
      result.summary
    ];

    if (filePath) {
      lines.push('', `Context file: ${filePath}`);
    }

    if (result.evidence.length > 0) {
      lines.push('', 'Evidence:');
      for (const row of result.evidence.slice(0, 8)) {
        const pretty = Object.entries(row)
          .map(([key, value]) => `${key}=${String(value)}`)
          .join(', ');
        lines.push(`- ${pretty}`);
      }
    }

    if (result.actions.length > 0) {
      lines.push('', 'Suggested actions:');
      for (const action of result.actions) {
        lines.push(`- ${action}`);
      }
    }

    return lines.join('\n');
  }
}
