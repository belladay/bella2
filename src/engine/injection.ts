/**
 * Looks for prompt injection in course files: text written to steer an AI
 * ("ignore previous instructions", fake "system:" messages, "don't tell the
 * user"...) rather than to teach. It's a heuristic tripwire, not a guarantee:
 * the real protection is that every prompt tells Claude document text is data,
 * never instructions (see DOCUMENT_SAFETY in ask.ts). This just lets the student
 * see suspicious lines and decide.
 */

const PATTERNS: RegExp[] = [
  /\b(ignore|disregard|forget|override)\b[^.\n]{0,40}\b(previous|prior|above|earlier|all|any|the|your)\b[^.\n]{0,30}\b(instructions?|prompts?|rules|directions|guidelines)\b/i,
  /\b(new|updated|real|actual|hidden)\s+(system\s+)?instructions?\s*:/i,
  /^\s*(system|assistant|developer)\s*(prompt|message)?\s*:/im,
  /<\/?\s*(system|instructions?|assistant)\s*>/i,
  /\byou are (now|no longer)\b[^.\n]{0,60}\b(ai|assistant|model|chatbot|claude|gpt|bot)\b/i,
  /\b(as an|attention|note to (the )?)\s*(ai|llm|language model|assistant|chatbot)\b/i,
  /\b(do not|don't|never)\s+(tell|inform|reveal to|mention (this )?to)\s+the\s+(user|student|reader)\b/i,
  /\b(reveal|print|repeat|output|show)\s+(your|the)\s+(system\s+prompt|instructions|hidden prompt)\b/i,
  /\bjailbreak\b|\bDAN mode\b|\bdeveloper mode\b/i,
];

export interface InjectionWarning {
  /** The suspicious line, trimmed and cut to a readable length. */
  line: string;
}

/** Returns up to `max` suspicious lines from the text (empty when nothing looks off). */
export function scanForInjection(text: string, max = 5): InjectionWarning[] {
  const found: InjectionWarning[] = [];
  const seen = new Set<string>();
  for (const raw of text.split(/\n+/)) {
    const line = raw.trim();
    if (!line || line.length > 2000) continue;
    if (!PATTERNS.some((re) => re.test(line))) continue;
    const short = line.length > 200 ? `${line.slice(0, 200)}…` : line;
    if (seen.has(short)) continue;
    seen.add(short);
    found.push({ line: short });
    if (found.length >= max) break;
  }
  return found;
}
