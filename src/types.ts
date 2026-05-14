export type ChatRole = 'system' | 'user' | 'assistant';

export interface ChatMessage {
  role: ChatRole;
  content: string;
  timestamp: number;
}

export interface ChatRequest {
  messages: ChatMessage[];
  activeFile?: string;
  workspaceRoot?: string;
}

export interface ChatResponse {
  content: string;
}

export interface LlmProvider {
  ask(input: ChatRequest): Promise<ChatResponse>;
}
