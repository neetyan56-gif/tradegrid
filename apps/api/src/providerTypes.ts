/*
 * The line between TradeGrid and AI companies. Each interface says what TradeGrid needs, not how one company works. Answers come back as
 * unknown and count only after their schema below accepted them. Keys stay in the Worker: no route returns one.
 */
export type Maker = { simulated: boolean };
export interface LanguageModel extends Maker {
  /** text has no email addresses, phone numbers or links in it. */
  understand(input: { text: string; services: string[] }, signal: AbortSignal): Promise<unknown>;
  /** Words only. Quantities and prices are never sent for changing and never read back. */
  invoiceWords(input: { title: string; description: string; records: { id: string; text: string }[] }, signal: AbortSignal): Promise<unknown>;
}
export interface VisionModel extends Maker { observe(input: { picture: Blob | { sceneId: string }; problem: string }, signal: AbortSignal): Promise<unknown> }
export interface ReceiptReader extends Maker { read(input: { picture: Blob | { paperId: string }; today: string }, signal: AbortSignal): Promise<unknown> }
export interface SpeechToText extends Maker { transcribe(input: { audio: Blob; language: string }, signal: AbortSignal): Promise<unknown> }
export interface Telephony extends Maker {
  /** True only for a webhook the phone company really signed. */
  verify(request: Request): Promise<boolean>;
  event(request: Request): Promise<unknown>;
  say(callId: string, text: string, signal: AbortSignal): Promise<void>;
  transfer(callId: string, to: string, signal: AbortSignal): Promise<void>;
  hangUp(callId: string, signal: AbortSignal): Promise<void>;
}
/** Read-only on purpose: a connector can fetch messages and nothing else, so it cannot send, delete or mark one. */
export interface MessageConnector extends Maker { list(input: { after: string | null; today: string; timezone: string; trade: string }, signal: AbortSignal): Promise<unknown> }
export interface Providers { language: LanguageModel | null; vision: VisionModel | null; receipts: ReceiptReader | null; speech: SpeechToText | null; telephony: Telephony | null; messages: MessageConnector | null }

export type ProviderProblem = 'timeout' | 'busy' | 'unavailable' | 'refused' | 'invalid_output';
/** What an adapter throws. Anything else it throws counts as unavailable. detail is for the server log and must hold no customer text. */
export class ProviderError extends Error { constructor(readonly code: ProviderProblem, readonly detail = '') { super(code); } }
