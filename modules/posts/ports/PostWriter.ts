import type { PostOutcome } from '../domain/postState';

/** The entry just written, and how its Post Prompt is built. Never the history. */
export interface PostRequest {
  entry: Record<string, string>;
  customTitles: Record<string, string>;
  promptTemplate: string;
}

export interface PostWriter {
  /** One attempt. Never rejects: whatever goes wrong, or an aborted `signal`, is a failed attempt. */
  write(request: PostRequest, signal: AbortSignal): Promise<PostOutcome>;
}
