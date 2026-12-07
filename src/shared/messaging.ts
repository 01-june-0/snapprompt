/**
 * Thin typed wrapper over chrome.runtime messaging.
 */
import type { Message, MessageResponse, ResponseFor } from './types';
import { StorageQuotaError, storageErrorKey } from './store';

export async function sendToBackground<M extends Message>(msg: M): Promise<ResponseFor<M>> {
  try {
    const response = (await chrome.runtime.sendMessage(msg)) as ResponseFor<M> | undefined;
    return response ?? { ok: false, error: 'no response from background' };
  } catch (e) {
    return { ok: false, error: String(e) };
  }
}

export function onMessage(
  handler: (
    msg: Message,
    sender: chrome.runtime.MessageSender,
  ) => void | Promise<MessageResponse> | MessageResponse,
): void {
  chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
    if (msg === null || typeof msg !== 'object' || Array.isArray(msg)) {
      sendResponse({ ok: false, error: 'common.invalidRequest' } satisfies MessageResponse);
      return false;
    }
    const replyError = (error: unknown) => {
      sendResponse({
        ok: false,
        error: error instanceof StorageQuotaError ? storageErrorKey(error) : String(error),
      } satisfies MessageResponse);
    };
    try {
      const result = handler(msg as Message, sender);
      if (result instanceof Promise) {
        result.then(sendResponse, replyError);
        return true; // keep channel open for async response
      }
      if (result !== undefined) sendResponse(result);
    } catch (error) {
      replyError(error);
    }
    return false;
  });
}
