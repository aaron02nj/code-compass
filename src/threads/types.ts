export interface SerializableRange {
  startLine: number;
  startChar: number;
  endLine: number;
  endChar: number;
}

export interface Answer {
  id: string;
  body: string;
  author: string;
  createdAt: number;
}

export interface Thread {
  id: string;
  uri: string;
  range: SerializableRange;
  selectedText: string;
  question: string;
  answers: Answer[];
  author: string;
  createdAt: number;
  resolved: boolean;
}
