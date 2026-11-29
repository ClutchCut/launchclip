// Telegram as a review channel (see remote.js for what a channel is): the Bot
// HTTP API over fetch, long polling, no webhook, so nothing listens on the
// network. The video is uploaded to Telegram's servers.
//
// Limits are the Bot API's own (https://core.telegram.org/bots/api, Bot API
// 10.5, read 2026-11-29): a bot uploads "video files of up to 50 MB", a
// caption is "0-1024 characters after entities parsing", a message 1-4096.
//
// The token is part of every request URL, so no URL and no raw error leaves
// this file: every failure is rebuilt as a message with the token cut out.
import { openAsBlob } from "node:fs";
import path from "node:path";

export const TELEGRAM_LIMITS = Object.freeze({ videoBytes: 50 * 1024 * 1024, caption: 1024, text: 4096 });
const API = "https://api.telegram.org";
const MAX_RETRY_WAIT = 60;

/** The bot token and allow-listed chat ids from the environment; throws a message that says what to set. */
export function telegramConfig(env = process.env) {
  const token = String(env.TELEGRAM_BOT_TOKEN ?? "").trim();
  if (!/^\d+:[A-Za-z0-9_-]{20,}$/.test(token)) {
    throw new Error(`${token ? "TELEGRAM_BOT_TOKEN does not look like a bot token" : "TELEGRAM_BOT_TOKEN is not set"}. Put the token BotFather gave you in the environment or in a git-ignored .env file (never on the command line): docs/guide/remote-review.md`);
  }
  const chats = String(env.TELEGRAM_REVIEW_CHATS ?? "").split(/[\s,]+/).filter(Boolean);
  const bad = chats.find((chat) => !/^-?\d+$/.test(chat));
  if (bad) throw new Error(`TELEGRAM_REVIEW_CHATS takes numeric chat ids separated by commas; "${bad.slice(0, 20)}" is not one. launchclip notes chats lists them.`);
  // A Bot API server of your own (https://core.telegram.org/bots/api#using-a-local-bot-api-server) instead of Telegram's.
  const api = String(env.TELEGRAM_API_URL ?? "").trim().replace(/\/+$/, "") || API;
  if (!/^https?:\/\//.test(api)) throw new Error("TELEGRAM_API_URL must be an http or https address");
  return { token, chats, api };
}

/**
 * options: token, chats (allow-listed chat ids), api (the Bot API server), fetch, sleep (tests).
 * → the channel remote.js drives.
 */
export function createTelegramChannel({ token, chats = [], api = API, fetch: fetchImpl = globalThis.fetch, sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms)) }) {
  const scrub = (value) => String(value ?? "").split(token).join("[token]");

  async function call(method, params, { timeoutMs = 60_000, retry = true } = {}) {
    let payload;
    try {
      const multipart = params instanceof FormData;
      const response = await fetchImpl(`${api}/bot${token}/${method}`, {
        method: "POST",
        ...(multipart ? { body: params } : { headers: { "Content-Type": "application/json" }, body: JSON.stringify(params ?? {}) }),
        signal: AbortSignal.timeout(timeoutMs)
      });
      payload = await response.json();
    } catch (error) {
      // error.cause can carry the request; only its scrubbed text is kept.
      throw new Error(`Telegram ${method} did not answer: ${scrub(error?.cause?.message ?? error?.message ?? error).slice(0, 200)}`);
    }
    if (payload?.ok) return payload.result;
    const wait = Number(payload?.parameters?.retry_after);
    if (retry && payload?.error_code === 429 && wait > 0 && wait <= MAX_RETRY_WAIT) {
      await sleep(wait * 1000);
      return call(method, params, { timeoutMs, retry: false });
    }
    const hint = payload?.error_code === 401 ? " (the token was refused: check TELEGRAM_BOT_TOKEN)"
      : payload?.error_code === 409 ? " (something else is reading this bot's updates: another launchclip notes watch, or a webhook set on the bot)" : "";
    throw Object.assign(new Error(`Telegram ${method} failed: ${scrub(payload?.description ?? "no description").slice(0, 300)}${hint}`), { code: payload?.error_code ?? null });
  }

  const chatName = (chat) => chat?.title ?? [chat?.first_name, chat?.last_name].filter(Boolean).join(" ");
  const person = (user) => [user?.first_name, user?.last_name].filter(Boolean).join(" ") || user?.username || "";

  return {
    name: "telegram",
    limits: TELEGRAM_LIMITS,
    chats: chats.map(String),

    /** Send a draft with its approve and reject buttons. → {message} */
    async sendDraft(chat, { file, caption }) {
      const form = new FormData();
      form.set("chat_id", String(chat));
      form.set("caption", caption.slice(0, TELEGRAM_LIMITS.caption));
      form.set("supports_streaming", "true");
      form.set("reply_markup", JSON.stringify({ inline_keyboard: [[{ text: "✅ Approve", callback_data: "approve" }, { text: "❌ Reject", callback_data: "reject" }]] }));
      form.set("video", await openAsBlob(file, { type: "video/mp4" }), path.basename(file));
      // An upload of up to 50 MB on a home connection.
      return { message: (await call("sendVideo", form, { timeoutMs: 15 * 60_000 })).message_id };
    },

    /** Send text, as a reply to one of the chat's messages when replyTo is given. → {message} */
    async sendText(chat, text, { replyTo } = {}) {
      const sent = await call("sendMessage", {
        chat_id: String(chat), text: text.slice(0, TELEGRAM_LIMITS.text),
        ...(replyTo ? { reply_parameters: { message_id: replyTo, allow_sending_without_reply: true } } : {})
      });
      return { message: sent.message_id };
    },

    /**
     * What arrived after cursor: {events}, oldest first. wait: seconds to hold
     * the request open when nothing is waiting. Every update yields an event
     * (kind "other" for what a review has no use for), so the cursor passes it.
     */
    async poll({ cursor = null, wait = 0 } = {}) {
      const updates = await call("getUpdates", { ...(cursor === null ? {} : { offset: cursor + 1 }), timeout: wait, allowed_updates: ["message", "callback_query"] }, { timeoutMs: (wait + 30) * 1000 });
      return {
        events: updates.map((update) => {
          const press = update.callback_query, message = update.message;
          if (press?.message?.chat && ["approve", "reject"].includes(press.data)) {
            return {
              cursor: update.update_id, kind: "verdict", mark: press.data, chat: String(press.message.chat.id), replyTo: press.message.message_id, from: person(press.from),
              // The phone shows a spinner on the button until the press is answered.
              ack: (text) => call("answerCallbackQuery", { callback_query_id: press.id, text: text.slice(0, 200) })
            };
          }
          if (message?.chat && typeof message.text === "string") {
            return {
              cursor: update.update_id, kind: "text", text: message.text, chat: String(message.chat.id), message: message.message_id, replyTo: message.reply_to_message?.message_id ?? null, from: person(message.from),
              ack: (text) => call("sendMessage", { chat_id: String(message.chat.id), text: text.slice(0, TELEGRAM_LIMITS.text), reply_parameters: { message_id: message.message_id, allow_sending_without_reply: true } })
            };
          }
          return { cursor: update.update_id, kind: "other", chat: String(press?.message?.chat?.id ?? message?.chat?.id ?? "") };
        })
      };
    },

    /** The chats that have written to the bot and are still in its queue: [{id, name}]. Reads without confirming, so nothing is consumed. */
    async listChats() {
      const seen = new Map();
      for (const update of await call("getUpdates", { timeout: 0, allowed_updates: ["message", "callback_query"] })) {
        const chat = update.message?.chat ?? update.callback_query?.message?.chat;
        if (chat) seen.set(String(chat.id), { id: String(chat.id), name: chatName(chat) });
      }
      return [...seen.values()];
    }
  };
}
