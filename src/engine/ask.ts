import Anthropic from "@anthropic-ai/sdk";

export const DEFAULT_MODEL = "claude-sonnet-5-5";

/** The small slice of the Anthropic client we use, so tests can pass a fake. */
export interface MessagesClient {
  messages: {
    create(params: {
      model: string;
      max_tokens: number;
      system: string;
      messages: { role: "user"; content: string | ContentBlock[] }[];
    }): Promise<{ content: Array<{ type: string; text?: string }> }>;
  };
}

export type ContentBlock =
  | { type: "text"; text: string }
  | { type: "image"; source: { type: "base64"; media_type: string; data: string } };

export interface AskInput {
  documentText: string;
  fileName: string;
  question: string;
  client?: MessagesClient;
  model?: string;
}

export interface ImageInput {
  /** Base64-encoded image data. */
  data: string;
  mediaType: string;
}

const IMAGE_SYSTEM_PROMPT = [
  "You are Bella, a study helper for a university student.",
  "Answer the student's question using ONLY what is visible in the image provided (a screenshot or photo of course material).",
  "If the image does not show the answer, say that it isn't in this image instead of guessing.",
  "Be clear and concise.",
].join(" ");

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

function replyText(response: { content: Array<{ type: string; text?: string }> }): string {
  return response.content
    .filter((b) => b.type === "text" && b.text)
    .map((b) => b.text)
    .join("\n")
    .trim();
}

export function imageBlock(image: ImageInput): ContentBlock {
  return { type: "image", source: { type: "base64", media_type: image.mediaType, data: image.data } };
}

/** Sends one image plus the question in one call and returns Claude's answer. */
export async function askAboutImage(input: {
  image: ImageInput;
  fileName: string;
  question: string;
  client?: MessagesClient;
  model?: string;
}): Promise<string> {
  const client = input.client ?? makeClient();
  const response = await client.messages.create({
    model: input.model ?? process.env.BELLA_MODEL ?? DEFAULT_MODEL,
    max_tokens: 2048,
    system: IMAGE_SYSTEM_PROMPT,
    messages: [
      {
        role: "user",
        content: [imageBlock(input.image), { type: "text", text: `Image: ${input.fileName}\n\nQuestion: ${input.question}` }],
      },
    ],
  });
  return replyText(response);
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
  return replyText(response);
}
