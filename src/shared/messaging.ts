/**
 * Thin typed wrapper over chrome.runtime messaging.
 */
import type { Message, MessageResponse } from './types';
import { StorageQuotaError, storageErrorKey } from './store';

export async function sendToBackground(msg: Message): Promise<MessageResponse> {
  try {
    return (await chrome.runtime.sendMessage(msg)) as MessageResponse;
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
