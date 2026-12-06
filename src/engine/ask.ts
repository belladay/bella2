import Anthropic from "@anthropic-ai/sdk";

export const DEFAULT_MODEL = "claude-sonnet-5-5";

/** The small slice of the Anthropic client we use, so tests can pass a fake. */
export interface MessagesClient {
  messages: {
    create(params: {
      model: string;
      max_tokens: number;
      system: string;
      messages: { role: "user"; content: string }[];
    }): Promise<{ content: Array<{ type: string; text?: string }> }>;
  };
}

export interface AskInput {
  documentText: string;
  fileName: string;
  question: string;
  client?: MessagesClient;
  model?: string;
}

const SYSTEM_PROMPT = [
  "You are Bella, a study helper for a university student.",
  "Answer the student's question using ONLY the course document provided.",
  "If the document does not contain the answer, say that it isn't covered in this file instead of guessing.",
  "Be clear and concise. Quote or point to the relevant part of the document when it helps.",
].join(" ");

export function buildUserMessage(fileName: string, documentText: string, question: string): string {
  return `<document name="${fileName}">\n${documentText}\n</document>\n\nQuestion: ${question}`;
}

export function makeClient(): MessagesClient {
  const apiKey = process.env.ANTHROPIC_API_KEY;
  if (!apiKey) {
    throw new Error("ANTHROPIC_API_KEY is not set. Put it in a .env file in the project folder.");
  }
  return new Anthropic({ apiKey }) as unknown as MessagesClient;
}

/** Sends the whole document plus the question in one call and returns Claude's answer. */
export async function askAboutDocument(input: AskInput): Promise<string> {
  if (!input.documentText.trim()) {
    throw new Error(`No text could be extracted from ${input.fileName} (it may be a scanned image PDF).`);
  }
  const client = input.client ?? makeClient();
  const response = await client.messages.create({
    model: input.model ?? process.env.BELLA_MODEL ?? DEFAULT_MODEL,
    max_tokens: 2048,
    system: SYSTEM_PROMPT,
    messages: [{ role: "user", content: buildUserMessage(input.fileName, input.documentText, input.question) }],
  });
  return response.content
    .filter((b) => b.type === "text" && b.text)
    .map((b) => b.text)
    .join("\n")
    .trim();
}
