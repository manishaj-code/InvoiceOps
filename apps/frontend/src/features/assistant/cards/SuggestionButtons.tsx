import { Button } from "@/components/ui/button";

/** Questions the user can ask with one click. Each one goes through the same chat route. */
export function SuggestionButtons({
  questions,
  label,
  disabled,
  singleRow = false,
  onAsk,
}: {
  questions: readonly string[];
  /** Accessible name of the group. */
  label: string;
  disabled?: boolean;
  /** One sideways-scrolling row, so a chip is never cut in half. */
  singleRow?: boolean;
  onAsk: (question: string) => void;
}) {
  return (
    <ul
      aria-label={label}
      className={singleRow ? "flex gap-2 overflow-x-auto p-1" : "flex flex-wrap gap-2"}
    >
      {questions.map((question) => (
        <li key={question} className={singleRow ? "shrink-0" : undefined}>
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="h-auto whitespace-normal rounded-full py-1.5 text-left"
            disabled={disabled}
            onClick={() => onAsk(question)}
          >
            {question}
          </Button>
        </li>
      ))}
    </ul>
  );
}
