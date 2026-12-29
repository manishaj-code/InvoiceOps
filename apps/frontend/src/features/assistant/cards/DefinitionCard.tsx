import type { ChatCard } from "@/types/assistant-chat";

type Definition = Extract<ChatCard, { type: "definition" }>;

/** A fixed, written definition. It is the same text whether or not AWS is on. */
export function DefinitionCard({ card }: { card: Definition }) {
  return (
    <section
      aria-label={card.title}
      className="space-y-2 rounded-lg border bg-card p-3 text-sm"
    >
      <h3 className="font-semibold">{card.title}</h3>
      <p>{card.definition}</p>
      {card.notes.length > 0 && (
        <ul className="list-disc space-y-1 pl-5 text-muted-foreground">
          {card.notes.map((note) => (
            <li key={note}>{note}</li>
          ))}
        </ul>
      )}
    </section>
  );
}
