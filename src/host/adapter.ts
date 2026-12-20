export interface HostCapabilities {
  graphRead: boolean; sessionList: boolean; sessionRead: boolean; modelInvocation: boolean;
  tutorTools: boolean; events: boolean; dataDirectory: boolean;
}
export interface GraphQuery { cursor?: string; limit?: number }
export interface HostGraphEntity {
  id: string; title: string; description: string; topicId?: string; aliases?: string[];
  createdAt?: number; updatedAt?: number;
}
export interface SessionQuery { sessionId?: string; includeTitle?: boolean; cursor?: string; limit?: number; fromTimestamp?: number; toTimestamp?: number }
export interface SessionSummary { title?: string; id: string; updatedAt: number }
export interface HostToolOccurrence { messageId: string; toolCallId: string; toolName: string; contentIndex: number }
export interface HostSelectedOption { index: number; label: string; value: string }
export type HostQuestionContext =
  | Readonly<{ kind: "free-text"; details?: string }>
  | Readonly<{ kind: "choice"; details?: string; multiSelect: boolean; options: readonly Readonly<HostSelectedOption>[] }>;
export type HostPracticeContext = Readonly<{ kind: "practice"; mode: "recall" | "discrimination" | "composition" }>;
export type HostTaskContext = HostQuestionContext | HostPracticeContext;
interface HostMessageIdentity { id: string; timestamp: number }
export type HostMessage = HostMessageIdentity & (
  | { kind: "text"; author: "learner" | "tutor" | "system"; text: string }
  | {
      kind: "question-answer"; author: "learner"; question: HostToolOccurrence;
      prompt: string; purpose: "knowledge-check" | "unspecified";
      answeredAt: string; dontKnow: boolean; selections: HostSelectedOption[];
      text?: string; other?: string; thinking?: string; readingThinking?: string;
      taskContext?: HostQuestionContext;
    }
  | { kind: "practice-thinking"; author: "learner"; problem: HostToolOccurrence; acknowledgementId: string; prompt: string; text: string;
      taskContext?: HostPracticeContext }
);
export interface HostSession { id: string; messages: HostMessage[]; updatedAt: number }
export interface SessionReader {
  listSessions(options: SessionQuery): AsyncIterable<SessionSummary>;
  getSession(sessionId: string): Promise<HostSession | null>;
  getMessage(sessionId: string, messageId: string): Promise<HostMessage | null>;
}
export interface ModelRequest { role: "rubric" | "assessment"; input: unknown; modelId?: string }
export interface ModelResponse { text: string; modelId: string }
export interface Disposable { dispose(): void }
export interface TutorToolDefinition { name: string; description: string; inputSchema: unknown; handler(input: unknown): Promise<unknown> }
export type SupportedHostEvent = "turn-settled" | "chats-changed";
export type HostEventHandler = (payload: unknown) => void;
export interface LearningHostAdapter extends SessionReader {
  getCapabilities(): Promise<HostCapabilities>;
  listGraphEntities(options: GraphQuery): AsyncIterable<HostGraphEntity>;
  invokeModel(request: ModelRequest, signal?: AbortSignal): Promise<ModelResponse>;
  registerTutorTools(tools: TutorToolDefinition[]): Disposable;
  subscribe(event: SupportedHostEvent, handler: HostEventHandler): Disposable;
  getDataDirectory(): string;
}
export class UnsupportedHostOperationError extends Error {
  constructor(readonly operation: string) { super(`Host does not support operation: ${operation}`); this.name = "UnsupportedHostOperationError"; }
}
