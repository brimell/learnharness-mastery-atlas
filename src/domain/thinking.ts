import type { Observation } from "./mastery";

export const processes = [
  "remember",
  "understand",
  "apply",
  "analyze",
  "evaluate",
  "create",
] as const;
export type CognitiveProcess = (typeof processes)[number];
export function isProcess(value: unknown): value is CognitiveProcess {
  return processes.some((process) => process === value);
}
export function thinkingEvidence(
  value: unknown,
  selection: boolean,
): { process?: CognitiveProcess } {
  if (value === undefined) return {};
  if (!isProcess(value) || selection)
    throw Error("A thinking process needs a learner-authored citation");
  return { process: value };
}
type Evidence = Observation & { process?: CognitiveProcess };
export function thinkingProfile(checks: Evidence[]) {
  return processes.map((process) => {
    const attempts = checks.filter((c) => c.process === process);
    const independent = attempts.filter(
      (c) => c.assistance === "independent" && c.outcome === "demonstrated",
    );
    const assisted = attempts.filter(
      (c) =>
        c.assistance !== "independent" &&
        c.assistance !== "unknown" &&
        c.outcome === "demonstrated",
    );
    const unknown = attempts.filter(
      (c) => c.assistance === "unknown" && c.outcome === "demonstrated",
    );
    const other = attempts.filter((c) => c.outcome !== "demonstrated");
    return {
      process,
      independent: independent.map((c) => c.id),
      assisted: assisted.map((c) => c.id),
      unknown: unknown.map((c) => c.id),
      other: other.map((c) => c.id),
    };
  });
}

// A suggestion is not an inference that the learner lacks the skill.
export function practicePrompt(
  checks: Evidence[],
  due: boolean,
  related?: string,
) {
  const latest = [...checks].sort((a, b) => b.timestamp - a.timestamp)[0];
  if (latest?.outcome === "not_demonstrated")
    return "Contrast a valid example with a near miss. Which condition changes the result, and why?";
  if (
    latest?.assistance === "worked_solution" ||
    latest?.assistance === "substantial_hint"
  )
    return "Set the worked answer aside. Solve a different example and explain why each step applies.";
  if (due)
    return "Without notes, reconstruct the key relationships. Then use them to explain a new case and compare with the original.";
  const demonstrated = new Set(
    checks
      .filter(
        (c) => c.assistance === "independent" && c.outcome === "demonstrated",
      )
      .map((c) => c.process),
  );
  if (!demonstrated.has("analyze"))
    return related
      ? "How does this idea depend on “" +
          related +
          "”? Predict what would change if that link were removed."
      : "Group examples by the principle that explains them. Compare two groups and explain why the distinction matters.";
  if (!demonstrated.has("evaluate"))
    return "Compare two possible approaches. Which fits a changed constraint better? Justify your choice with a counterexample.";
  return "Design a new case where this idea connects to another concept. Explain the connection and test where it breaks down.";
}
