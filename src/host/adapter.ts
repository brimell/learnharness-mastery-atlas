export interface HostCapabilities {
  graphRead: boolean; sessionList: boolean; sessionRead: boolean; modelInvocation: boolean;
  tutorTools: boolean; events: boolean; dataDirectory: boolean;
}
export interface GraphQuery { cursor?: string; limit?: number }
export interface HostGraphEntity {
  id: string; title: string; description: string; topicId?: string; aliases?: string[];
  createdAt?: number; updatedAt?: number;
}
export interface SessionQuery { cursor?: string; limit?: number; fromTimestamp?: number; toTimestamp?: number }
export interface SessionSummary { id: string; updatedAt: number }
export interface HostMessage { id: string; author: "learner" | "tutor" | "system"; text: string; timestamp: number }
export interface HostSession { id: string; messages: HostMessage[]; updatedAt: number }
export interface ModelRequest { role: "rubric" | "assessment"; input: unknown; modelId?: string }
export interface ModelResponse { text: string; modelId: string }
export interface Disposable { dispose(): void }
export interface TutorToolDefinition { name: string; description: string; inputSchema: unknown; handler(input: unknown): Promise<unknown> }
export type SupportedHostEvent = "turn-settled" | "chats-changed";
export type HostEventHandler = (payload: unknown) => void;
export interface LearningHostAdapter {
  getCapabilities(): Promise<HostCapabilities>;
  listGraphEntities(options: GraphQuery): AsyncIterable<HostGraphEntity>;
  listSessions(options: SessionQuery): AsyncIterable<SessionSummary>;
  getSession(sessionId: string): Promise<HostSession>;
  getMessage(sessionId: string, messageId: string): Promise<HostMessage | null>;
  invokeModel(request: ModelRequest, signal?: AbortSignal): Promise<ModelResponse>;
  registerTutorTools(tools: TutorToolDefinition[]): Disposable;
  subscribe(event: SupportedHostEvent, handler: HostEventHandler): Disposable;
  getDataDirectory(): string;
}
export class UnsupportedHostOperationError extends Error {
  constructor(readonly operation: string) { super(`Host does not support operation: ${operation}`); this.name = "UnsupportedHostOperationError"; }
}
