
/**
 * LLM Chat Application Template
 * Cloudflare Workers AI
 */

import { Env } from "./types";

// Workers AI Model
const MODEL_ID = "@cf/meta/llama-3.1-8b-instruct";

// System Prompt
const SYSTEM_PROMPT =
  "You are a helpful, friendly assistant. Provide concise and accurate responses.";

interface Message {
  role: "user" | "assistant";
  content: string;
}

interface ChatRequest {
  messages: Message[];
}

export default {
  async fetch(
    request: Request,
    env: Env,
    ctx: ExecutionContext,
  ): Promise<Response> {
    const url = new URL(request.url);

    // Frontend assets
    if (url.pathname === "/" || !url.pathname.startsWith("/api/")) {
      return env.ASSETS.fetch(request);
    }

    // Chat endpoint
    if (url.pathname === "/api/chat") {
      if (request.method !== "POST") {
        return new Response("Method not allowed", {
          status: 405,
          headers: {
            Allow: "POST",
          },
        });
      }

      return handleChatRequest(request, env);
    }

    return new Response("Not found", {
      status: 404,
    });
  },
} satisfies ExportedHandler<Env>;


/**
 * Handle chat request
 */
async function handleChatRequest(
  request: Request,
  env: Env,
): Promise<Response> {
  try {
    // Parse JSON request
    const body = (await request.json()) as ChatRequest;

    // Validate messages
    if (!Array.isArray(body.messages) || body.messages.length === 0) {
      return Response.json(
        {
          error: "Messages are required.",
        },
        { status: 400 },
      );
    }

    // Clean messages
    const messages: Message[] = body.messages
      .filter(
        (message) =>
          message &&
          (message.role === "user" ||
            message.role === "assistant") &&
          typeof message.content === "string" &&
          message.content.trim().length > 0,
      )
      .slice(-30)
      .map((message) => ({
        role: message.role,
        content: message.content.trim(),
      }));

    if (messages.length === 0) {
      return Response.json(
        {
          error: "No valid messages found.",
        },
        { status: 400 },
      );
    }

    // Add system prompt
    const conversation = [
      {
        role: "system" as const,
        content: SYSTEM_PROMPT,
      },
      ...messages,
    ];

    // Run Workers AI
    const result = await env.AI.run(
      MODEL_ID,
      {
        messages: conversation,
        stream: true,
        max_tokens: 1024,
      },
    );

    // Return SSE stream
    return new Response(result as ReadableStream, {
      status: 200,
      headers: {
        "Content-Type": "text/event-stream; charset=utf-8",
        "Cache-Control": "no-cache, no-transform",
        "Connection": "keep-alive",
      },
    });

  } catch (error) {
    // Detailed error logging
    console.error("Workers AI Error Details:", {
      name:
        error instanceof Error
          ? error.name
          : "UnknownError",

      message:
        error instanceof Error
          ? error.message
          : String(error),

      stack:
        error instanceof Error
          ? error.stack
          : undefined,
    });

    return Response.json(
      {
        error: "Error processing chat request",
        details:
          error instanceof Error
            ? error.message
            : String(error),
      },
      {
        status: 500,
        headers: {
          "Content-Type": "application/json",
        },
      },
    );
  }
}
