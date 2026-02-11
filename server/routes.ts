import type { Express } from "express";
import { createServer, type Server } from "http";
import { storage } from "./storage";
import { startScraping, isScrapingActive } from "./scraper";
import { uploadAllEventsToR2, isR2Configured } from "./r2";

export async function registerRoutes(
  httpServer: Server,
  app: Express,
): Promise<Server> {
  app.get("/api/events", async (_req, res) => {
    try {
      const events = await storage.getAllEvents();
      res.json(events);
    } catch (err: any) {
      res.status(500).json({ message: err.message });
    }
  });

  app.get("/api/events/:id", async (req, res) => {
    try {
      const event = await storage.getEventById(req.params.id);
      if (!event) {
        return res.status(404).json({ message: "Event not found" });
      }
      res.json(event);
    } catch (err: any) {
      res.status(500).json({ message: err.message });
    }
  });

  app.get("/api/stats", async (_req, res) => {
    try {
      const stats = await storage.getEventStats();
      res.json(stats);
    } catch (err: any) {
      res.status(500).json({ message: err.message });
    }
  });

  app.get("/api/scrape/status", async (_req, res) => {
    try {
      const job = await storage.getLatestScrapeJob();
      res.json(job);
    } catch (err: any) {
      res.status(500).json({ message: err.message });
    }
  });

  app.post("/api/scrape/start", async (_req, res) => {
    try {
      if (await isScrapingActive()) {
        return res
          .status(409)
          .json({ message: "A scraping job is already running" });
      }
      const jobId = await startScraping();
      res.json({ jobId, message: "Scraping started" });
    } catch (err: any) {
      res.status(500).json({ message: err.message });
    }
  });

  app.get("/api/venues", async (req, res) => {
    try {
      const building = req.query.building as string;
      if (!building) {
        return res.status(400).json({ message: "building query parameter required" });
      }
      const events = await storage.getEventsByVenue(building);
      res.json(events);
    } catch (err: any) {
      res.status(500).json({ message: err.message });
    }
  });

  app.get("/api/r2/status", async (_req, res) => {
    res.json({ configured: isR2Configured() });
  });

  app.post("/api/r2/upload-all", async (_req, res) => {
    try {
      if (!isR2Configured()) {
        return res.status(400).json({
          message:
            "R2 is not configured. Set R2_ACCOUNT_ID, R2_ACCESS_KEY_ID, R2_SECRET_ACCESS_KEY, and R2_BUCKET_NAME.",
        });
      }
      const result = await uploadAllEventsToR2();
      res.json(result);
    } catch (err: any) {
      res.status(500).json({ message: err.message });
    }
  });

  return httpServer;
}
