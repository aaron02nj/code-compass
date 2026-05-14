import * as vscode from 'vscode';
import { randomUUID } from 'crypto';
import { Answer, Thread } from './types';

const STORAGE_KEY = 'repoContextChat.threads';

export class ThreadStore {
  private threads: Thread[];

  constructor(private readonly workspaceState: vscode.Memento) {
    this.threads = this.workspaceState.get<Thread[]>(STORAGE_KEY, []);
  }

  getAll(): Thread[] {
    return this.threads;
  }

  getByUri(uri: string): Thread[] {
    return this.threads.filter((thread) => thread.uri === uri);
  }

  get(id: string): Thread | undefined {
    return this.threads.find((thread) => thread.id === id);
  }

  add(thread: Omit<Thread, 'id' | 'answers' | 'createdAt' | 'resolved'>): Thread {
    const created: Thread = {
      ...thread,
      id: randomUUID(),
      answers: [],
      createdAt: Date.now(),
      resolved: false
    };
    this.threads.push(created);
    void this.persist();
    return created;
  }

  addAnswer(threadId: string, body: string, author: string): Answer | undefined {
    const thread = this.get(threadId);
    if (!thread) {
      return undefined;
    }

    const answer: Answer = {
      id: randomUUID(),
      body,
      author,
      createdAt: Date.now()
    };
    thread.answers.push(answer);
    void this.persist();
    return answer;
  }

  resolve(threadId: string): void {
    const thread = this.get(threadId);
    if (!thread) {
      return;
    }

    thread.resolved = true;
    void this.persist();
  }

  unresolve(threadId: string): void {
    const thread = this.get(threadId);
    if (!thread) {
      return;
    }

    thread.resolved = false;
    void this.persist();
  }

  delete(threadId: string): void {
    this.threads = this.threads.filter((thread) => thread.id !== threadId);
    void this.persist();
  }

  private async persist(): Promise<void> {
    await this.workspaceState.update(STORAGE_KEY, this.threads);
  }
}
