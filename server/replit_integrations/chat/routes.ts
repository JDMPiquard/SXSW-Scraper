import type { Express, Request, Response } from "express";
import Anthropic from "@anthropic-ai/sdk";
import { chatStorage } from "./storage";
import { getPostHogClient } from "../../posthog";
import { v4 as uuidv4 } from "uuid";

const anthropic = new Anthropic({
  apiKey: process.env.AI_INTEGRATIONS_ANTHROPIC_API_KEY,
  baseURL: process.env.AI_INTEGRATIONS_ANTHROPIC_BASE_URL,
});

export function registerChatRoutes(app: Express): void {
  // Get all conversations
  app.get("/api/conversations", async (req: Request, res: Response) => {
    try {
      const conversations = await chatStorage.getAllConversations();
      res.json(conversations);
    } catch (error) {
      console.error("Error fetching conversations:", error);
      res.status(500).json({ error: "Failed to fetch conversations" });
    }
  });

  // Get single conversation with messages
  app.get("/api/conversations/:id", async (req: Request, res: Response) => {
    try {
      const id = parseInt(req.params.id);
      const conversation = await chatStorage.getConversation(id);
      if (!conversation) {
        return res.status(404).json({ error: "Conversation not found" });
      }
      const messages = await chatStorage.getMessagesByConversation(id);
      res.json({ ...conversation, messages });
    } catch (error) {
      console.error("Error fetching conversation:", error);
      res.status(500).json({ error: "Failed to fetch conversation" });
    }
  });

  // Create new conversation
  app.post("/api/conversations", async (req: Request, res: Response) => {
    try {
      const { title } = req.body;
      const conversation = await chatStorage.createConversation(title || "New Chat");
      res.status(201).json(conversation);
    } catch (error) {
      console.error("Error creating conversation:", error);
      res.status(500).json({ error: "Failed to create conversation" });
    }
  });

  // Delete conversation
  app.delete("/api/conversations/:id", async (req: Request, res: Response) => {
    try {
      const id = parseInt(req.params.id);
      await chatStorage.deleteConversation(id);
      res.status(204).send();
    } catch (error) {
      console.error("Error deleting conversation:", error);
      res.status(500).json({ error: "Failed to delete conversation" });
    }
  });

  // Send message and get AI response (streaming)
  app.post("/api/conversations/:id/messages", async (req: Request, res: Response) => {
    try {
      const conversationId = parseInt(req.params.id);
      const { content } = req.body;

      // Save user message
      await chatStorage.createMessage(conversationId, "user", content);

      // Get conversation history for context
      const messages = await chatStorage.getMessagesByConversation(conversationId);
      const chatMessages = messages.map((m) => ({
        role: m.role as "user" | "assistant",
        content: m.content,
      }));

      // Set up SSE
      res.setHeader("Content-Type", "text/event-stream");
      res.setHeader("Cache-Control", "no-cache");
      res.setHeader("Connection", "keep-alive");

      const model = "claude-sonnet-4-5";
      const startTime = Date.now();
      const phClient = getPostHogClient();

      // Stream response from Anthropic
      const stream = anthropic.messages.stream({
        model,
        max_tokens: 2048,
        messages: chatMessages,
      });

      let fullResponse = "";

      for await (const event of stream) {
        if (event.type === "content_block_delta" && event.delta.type === "text_delta") {
          const content = event.delta.text;
          if (content) {
            fullResponse += content;
            res.write(`data: ${JSON.stringify({ content })}\n\n`);
          }
        }
      }

      const finalMessage = await stream.finalMessage();
      if (phClient) {
        const traceId = uuidv4();
        phClient.capture({
          distinctId: "sxsw-server",
          event: "$ai_generation",
          properties: {
            $ai_provider: "anthropic",
            $ai_model: model,
            $ai_input: JSON.stringify(chatMessages),
            $ai_output_choices: [{ role: "assistant", content: fullResponse }],
            $ai_input_tokens: finalMessage.usage?.input_tokens,
            $ai_output_tokens: finalMessage.usage?.output_tokens,
            $ai_latency: (Date.now() - startTime) / 1000,
            $ai_is_error: false,
            $ai_trace_id: traceId,
            task: "chat_streaming",
            conversation_id: conversationId,
          },
        });
        phClient.flush().catch((err: any) => {
          console.error("[PostHog] Failed to flush chat event:", err.message);
        });
        console.log(`[PostHog] Captured chat streaming event (trace: ${traceId})`);
      }

      // Save assistant message
      await chatStorage.createMessage(conversationId, "assistant", fullResponse);

      res.write(`data: ${JSON.stringify({ done: true })}\n\n`);
      res.end();
    } catch (error: any) {
      const phClient = getPostHogClient();
      if (phClient) {
        const traceId = uuidv4();
        phClient.capture({
          distinctId: "sxsw-server",
          event: "$ai_generation",
          properties: {
            $ai_provider: "anthropic",
            $ai_model: "claude-sonnet-4-5",
            $ai_is_error: true,
            $ai_error: error.message,
            $ai_trace_id: traceId,
            task: "chat_streaming",
          },
        });
        phClient.flush().catch(() => {});
      }
      console.error("Error sending message:", error);
      if (res.headersSent) {
        res.write(`data: ${JSON.stringify({ error: "Failed to send message" })}\n\n`);
        res.end();
      } else {
        res.status(500).json({ error: "Failed to send message" });
      }
    }
  });
}

