import { Router } from "express";
import mongoose from "mongoose";
import { Announcement } from "../../models/Announcement.js";
import { requireAdmin, requireAuth } from "../auth/auth.middleware.js";
import {
  AnnouncementValidationError,
  validateAnnouncementInput
} from "./announcement.validation.js";

function announcementResponse(announcement) {
  return {
    id: announcement._id.toString(),
    title: announcement.title,
    message: announcement.message,
    type: announcement.type,
    displayStartAt: announcement.displayStartAt,
    displayEndAt: announcement.displayEndAt,
    status: announcement.status,
    createdAt: announcement.createdAt,
    updatedAt: announcement.updatedAt
  };
}

export function createAnnouncementRoutes() {
  const publicRouter = Router();
  const adminRouter = Router();

  publicRouter.get("/", async (req, res, next) => {
    try {
      const now = new Date();
      const announcements = await Announcement.find({
        status: "published",
        displayStartAt: { $lte: now },
        $or: [
          { displayEndAt: null },
          { displayEndAt: { $gte: now } }
        ]
      }).sort({ displayStartAt: -1, createdAt: -1 }).limit(20).lean();
      res.set("Cache-Control", "public, max-age=60");
      return res.json({ announcements: announcements.map(announcementResponse) });
    } catch (error) {
      return next(error);
    }
  });

  adminRouter.use(requireAuth, requireAdmin);

  adminRouter.get("/", async (req, res, next) => {
    try {
      const announcements = await Announcement.find().sort({ updatedAt: -1 }).lean();
      res.set("Cache-Control", "private, no-store");
      return res.json({ announcements: announcements.map(announcementResponse) });
    } catch (error) {
      return next(error);
    }
  });

  adminRouter.post("/", async (req, res, next) => {
    try {
      const fields = validateAnnouncementInput(req.body);
      const announcement = await Announcement.create(fields);
      return res.status(201).json({ announcement: announcementResponse(announcement) });
    } catch (error) {
      if (error instanceof AnnouncementValidationError || error.name === "ValidationError") {
        return res.status(400).json({
          error: { code: "INVALID_ANNOUNCEMENT", message: error.message }
        });
      }
      return next(error);
    }
  });

  adminRouter.patch("/:announcementId", async (req, res, next) => {
    try {
      if (!mongoose.isValidObjectId(req.params.announcementId)) {
        return res.status(400).json({
          error: { code: "INVALID_ANNOUNCEMENT_ID", message: "Invalid announcement ID." }
        });
      }
      const fields = validateAnnouncementInput(req.body, { partial: true });
      if (Object.keys(fields).length === 0) {
        return res.status(400).json({
          error: { code: "INVALID_ANNOUNCEMENT", message: "Provide at least one announcement field to update." }
        });
      }

      const announcement = await Announcement.findById(req.params.announcementId);
      if (!announcement) {
        return res.status(404).json({
          error: { code: "ANNOUNCEMENT_NOT_FOUND", message: "Announcement not found." }
        });
      }
      Object.assign(announcement, fields);
      await announcement.save();
      return res.json({ announcement: announcementResponse(announcement) });
    } catch (error) {
      if (error instanceof AnnouncementValidationError || error.name === "ValidationError") {
        return res.status(400).json({
          error: { code: "INVALID_ANNOUNCEMENT", message: error.message }
        });
      }
      return next(error);
    }
  });

  return { adminRouter, publicRouter };
}
