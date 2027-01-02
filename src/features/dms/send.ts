import type { QueryClient } from "@tanstack/react-query";
import type { Attachment, Message, StickerToSend } from "../messages/types";
import { finishPictures } from "../pictures/convert";
import { serverKeys } from "../server/hooks";
import type { ServerInfo } from "../server/types";
import { combinedProgress, type Progress } from "../transfers/store";
import { editDirectMessage, forwardMessage, sendDirectMessage, uploadAttachment, type ForwardCopy, type ForwardTarget } from "./api";
import { bodyIdOf, describeAttachments, sealerFor, sentAs } from "./crypto/session";
import { fileOf, sendSealedFiles } from "./sealedFiles";

/**
 * Writing direct messages. Each goes out end-to-end encrypted, unless the other person has never had an app that can
 * read such a message (see `sealerFor`).
 */

interface Outgoing {
  peer: string;
  text: string;
  files?: File[];
  replyToMessageId?: string;
  nonce?: string;
  onProgress?: (progress: Progress) => void;
}

export type SentMessage = { conversationId: string; messageId: string } & Pick<Message, "attachments" | "encryption">;

const serverInfo = (client: QueryClient) => client.getQueryData<ServerInfo>(serverKeys.info);

async function uploadPlain(client: QueryClient, files: File[], onProgress?: (progress: Progress) => void): Promise<Attachment[]> {
  const finished = await finishPictures(files, serverInfo(client));
  const forFile = onProgress && combinedProgress(finished.map((f) => f.size), onProgress);
  return Promise.all(finished.map((file, i) => uploadAttachment(file, forFile?.(i))));
}

export async function sendDirect(client: QueryClient, { peer, text, files = [], onProgress, ...rest }: Outgoing): Promise<SentMessage> {
  const seal = await sealerFor(client, peer);
  if (!seal) {
    const attachments = await uploadPlain(client, files, onProgress);
    const { conversationId, messageId } = await sendDirectMessage({ ...rest, peer, text, attachments });
    return { conversationId, messageId, attachments };
  }
  const { entries, attachments } = await sendSealedFiles(files, serverInfo(client), onProgress);
  const encrypted = await seal({ id: crypto.randomUUID(), text, files: entries });
  const { conversationId, messageId } = await sendDirectMessage({ ...rest, peer, text, encrypted, attachments });
  sentAs(messageId, encrypted);
  return { conversationId, messageId, attachments: describeAttachments(attachments, entries), encryption: { state: "open" } };
}

/** A sticker is the server's own picture, so it goes out as it is. */
export const sendDirectSticker = (input: { peer: string; sticker: StickerToSend; replyToMessageId?: string; nonce: string }) => sendDirectMessage({ ...input, text: "" });

/** Changes the text of a message. One that was encrypted stays so, with the same files. */
export async function editDirect(client: QueryClient, peer: string, message: Message | undefined, id: string, text: string) {
  if (!message?.encryption) return editDirectMessage(id, text);
  const seal = await sealerFor(client, peer);
  if (!seal) throw new Error("This message is encrypted, and its edit can't be right now.");
  const files = message.attachments.flatMap((a) => (a.sealed ? [a.sealed] : []));
  return editDirectMessage(id, text, await seal({ id: bodyIdOf(id) ?? crypto.randomUUID(), text, files }));
}

/**
 * Passes a message on. The server copies what it can read by itself; where it can't read the original, or must not
 * read the copy, the text and files are sent again from here. Stickers are always the server's to copy.
 */
export async function forwardDirect(client: QueryClient, message: Message, target: ForwardTarget): Promise<{ conversationId: string | null }> {
  const seal = "peer" in target ? await sealerFor(client, target.peer) : null;
  if (!seal && !message.encryption) return forwardMessage(message.id, target);
  if (message.encryption && message.encryption.state !== "open") throw new Error("This message couldn't be read here, so it can't be forwarded.");

  const files = await Promise.all(message.attachments.filter((a) => a.type !== "sticker").map(fileOf));
  let copy: ForwardCopy;
  if (seal) {
    const { entries, attachments } = await sendSealedFiles(files, serverInfo(client));
    copy = { encrypted: await seal({ id: crypto.randomUUID(), text: message.text, files: entries }), attachments };
  } else copy = { message: message.text, attachments: await uploadPlain(client, files) };
  return forwardMessage(message.id, target, copy);
}
