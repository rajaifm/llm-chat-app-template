
/**
 * LLM Chat Application
 * Cloudflare Workers AI
 *
 * Supports streaming chat responses using Server-Sent Events (SSE).
 */

import { Env } from "./types";

// Workers AI Model
const MODEL_ID = "@cf/meta/llama-3.1-8b-instruct-fp8";

// Default system prompt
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

    // Chat API
    if (url.pathname === "/api/chat") {
      if (request.method !== "POST") {
        return new Response("Method not allowed", {
          status: 405,
          headers: { Allow: "POST" },
        });
      }

      return handleChatRequest(request, env);
    }

    return new Response("Not found", { status: 404 });
  },
} satisfies ExportedHandler<Env>;


/**
 * Handle chat requests
 */
async function handleChatRequest(
  request: Request,
  env: Env,
): Promise<Response> {
  try {
    // Parse request body
    const body = (await request.json()) as ChatRequest;

    // Validate messages
    if (!Array.isArray(body.messages) || body.messages.length === 0) {
      return Response.json(
        { error: "Messages are required." },
        { status: 400 },
      );
    }

    // Validate and sanitize messages
    const messages: Message[] = body.messages
      .filter(
        (message) =>
          message &&
          (message.role === "user" || message.role === "assistant") &&
          typeof message.content === "string" &&
          message.content.trim().length > 0,
      )
      .slice(-50)
      .map((message) => ({
        role: message.role,
        content: message.content.trim(),
      }));

    if (messages.length === 0) {
      return Response.json(
        { error: "No valid messages found." },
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

    // Run Workers AI with streaming enabled
    const stream = await env.AI.run(
      MODEL_ID,
      {
        messages: conversation,
        stream: true,
      },
    );

    // Return streaming response
    return new Response(stream as ReadableStream, {
      headers: {
        "Content-Type": "text/event-stream; charset=utf-8",
        "Cache-Control": "no-cache, no-transform",
        "Connection": "keep-alive",
        "X-Content-Type-Options": "nosniff",
      },
    });

  } catch (error) {
    // Log detailed error for Cloudflare Observability
    console.error("Workers AI Error Details:", {
      name: error instanceof Error ? error.name : "UnknownError",
      message: error instanceof Error ? error.message : String(error),
      stack: error instanceof Error ? error.stack : undefined,
    });

    return Response.json(
      {
        error: "Error processing chat request",
        details:
          error instanceof Error
            ? error.message
            : String(error),
      },
      { status: 500 },
    );
  }
}
