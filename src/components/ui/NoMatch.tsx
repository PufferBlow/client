import { fishUrl } from "@pufferblow/spines";

/** A search in the picker that found nothing: a surprised puffer and what was looked for. */
export function NoMatch({ what, query }: { what: string; query: string }) {
  return (
    <div className="flex h-full flex-col items-center justify-center gap-3 px-6 text-center">
      <img src={fishUrl("surprised", "sage")} alt="" width={64} height={64} draggable={false} className="size-16 select-none" />
      <p className="m-0 max-w-full truncate text-sm text-text-tertiary">
        No {what} called &ldquo;{query}&rdquo;.
      </p>
    </div>
  );
}
