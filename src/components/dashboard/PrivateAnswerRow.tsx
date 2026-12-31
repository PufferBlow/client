import { useMemo } from "react";
import { EyeOff } from "lucide-react";
import type { PrivateAnswer } from "../../features/bots/slash";
import { parseMarkdown } from "../../lib/markdown";
import { BotTag } from "../ui/BotTag";
import { Markdown } from "../ui/Markdown";
import { Avatar } from "./Avatar";

/** What a bot answered to a slash command, for this person alone: among the messages, but marked as not one of them. */
export function PrivateAnswerRow({ answer }: { answer: PrivateAnswer }) {
  const blocks = useMemo(() => parseMarkdown(answer.text), [answer.text]);
  const at = new Date(answer.createdAt);
  return (
    <article
      data-private-answer={answer.id}
      tabIndex={0}
      aria-label={`${answer.botName} answered /${answer.command}, only you can see this`}
      className="mt-[14px] flex gap-[14px] bg-text/[0.035] px-4 py-2 outline-none first:mt-0 focus-visible:bg-text/[0.06]"
    >
      <div className="w-10 shrink-0">
        <Avatar name={answer.botName} src={null} seed={answer.botId} size={40} />
      </div>
      <div className="min-w-0 flex-1">
        <header className="flex flex-wrap items-baseline gap-2">
          <span className="pb-username">{answer.botName}</span>
          <BotTag />
          <time dateTime={answer.createdAt} title={at.toLocaleString([], { dateStyle: "full", timeStyle: "short" })} className="pb-timestamp">
            {at.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })}
          </time>
        </header>
        <div className="whitespace-pre-wrap break-words text-base leading-normal text-text-body">
          <Markdown blocks={blocks} />
        </div>
        <p className="pb-meta m-0 mt-1 flex items-center gap-1.5">
          <EyeOff size={13} aria-hidden="true" />
          Only you can see this. You used /{answer.command}.
        </p>
      </div>
    </article>
  );
}
