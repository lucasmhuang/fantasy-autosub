import { cn } from "../lib/cn";

export type HeadlineAnswerProps = {
  // Starters designated OUT, and starters suspended.
  out: number;
  suspended: number;
  // That the commissioner settles every request, in a playoff week.
  sentence?: string | null;
};

function answer(out: number, suspended: number): { words: string; tone: string | null } {
  if (out > 0) {
    return { words: out === 1 ? "1 starter is OUT" : `${out} starters are OUT`, tone: "is-out" };
  }
  if (suspended > 0) {
    return {
      words: suspended === 1 ? "1 starter is suspended" : `${suspended} starters are suspended`,
      tone: "is-susp",
    };
  }
  return { words: "No one is OUT", tone: null };
}

// The team page's answer to "do I have a problem?", under the team's name.
export function HeadlineAnswer({ out, suspended, sentence }: HeadlineAnswerProps) {
  const { words, tone } = answer(out, suspended);
  return (
    <div className="answer">
      <p className={cn("answer-words", tone)}>{words}</p>
      {sentence && <p>{sentence}</p>}
    </div>
  );
}
