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
    const result = handler(msg as Message, sender);
    if (result instanceof Promise) {
      result.then(sendResponse, (error: unknown) => {
        sendResponse({
          ok: false,
          error: error instanceof StorageQuotaError ? storageErrorKey(error) : String(error),
        } satisfies MessageResponse);
      });
      return true; // keep channel open for async response
    }
    if (result !== undefined) sendResponse(result);
    return false;
  });
}
