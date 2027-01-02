import test from "node:test";
import assert from "node:assert/strict";
import express from "express";
import mongoose from "mongoose";
import { Announcement } from "../src/models/Announcement.js";
import { User } from "../src/models/User.js";
import { createAnnouncementRoutes } from "../src/modules/announcements/announcements.routes.js";
import {
  AnnouncementValidationError,
  validateAnnouncementInput
} from "../src/modules/announcements/announcement.validation.js";

const startAt = "2027-01-03T08:00:00.000Z";
const endAt = "2027-01-05T08:00:00.000Z";

test("announcement validation accepts safe scheduled content and rejects invalid input", () => {
  assert.deepEqual(validateAnnouncementInput({
    title: "  Holiday notice ",
    message: " Gym closed on the confirmed date. ",
    type: "closure",
    displayStartAt: startAt,
    displayEndAt: endAt,
    status: "draft"
  }), {
    title: "Holiday notice",
    message: "Gym closed on the confirmed date.",
    type: "closure",
    displayStartAt: new Date(startAt),
    displayEndAt: new Date(endAt),
    status: "draft"
  });

  assert.throws(() => validateAnnouncementInput({
    title: "Bad dates",
    message: "This end comes first.",
    displayStartAt: endAt,
    displayEndAt: startAt
  }), AnnouncementValidationError);
  assert.throws(() => validateAnnouncementInput({
    title: "No timezone",
    message: "Date must include timezone.",
    displayStartAt: "2027-01-03T08:00"
  }), AnnouncementValidationError);
  assert.throws(() => validateAnnouncementInput({
    title: "Unexpected field",
    message: "Unsupported input is rejected.",
    displayStartAt: startAt,
    isPublic: true
  }), AnnouncementValidationError);
});

test("announcement model rejects invalid display windows", async () => {
  const announcement = new Announcement({
    title: "Invalid window",
    message: "End date must follow start date.",
    displayStartAt: endAt,
    displayEndAt: startAt
  });
  await assert.rejects(announcement.validate(), /Display end must be later than display start/);
});

test("public announcements are filtered and admin routes enforce roles", async () => {
  const adminId = new mongoose.Types.ObjectId();
  const memberId = new mongoose.Types.ObjectId();
  const now = new Date();
  const publicItem = {
    _id: new mongoose.Types.ObjectId(),
    title: "Gym notice",
    message: "Confirmed public update.",
    type: "announcement",
    displayStartAt: now,
    displayEndAt: null,
    status: "published",
    createdAt: now,
    updatedAt: now
  };
  let savedItem = null;
  let publicFilter = null;
  const originalFindUser = User.findById;
  const originalFind = Announcement.find;
  const originalCreate = Announcement.create;
  const originalFindById = Announcement.findById;

  User.findById = async (id) => {
    if (id.toString() === adminId.toString()) return { _id: adminId, role: "admin", status: "active" };
    if (id.toString() === memberId.toString()) return { _id: memberId, role: "member", status: "active" };
    return null;
  };
  Announcement.find = (filter) => {
    publicFilter = filter;
    return {
      sort() {
        return this;
      },
      limit() {
        return this;
      },
      lean: async () => [publicItem]
    };
  };
  Announcement.create = async (fields) => {
    savedItem = {
      _id: new mongoose.Types.ObjectId(),
      ...fields,
      createdAt: now,
      updatedAt: now
    };
    return savedItem;
  };
  Announcement.findById = async (id) => (
    savedItem && savedItem._id.toString() === id
      ? {
          ...savedItem,
          async save() {
            savedItem = { ...this, save: undefined, updatedAt: new Date() };
            Object.assign(this, savedItem);
            return this;
          }
        }
      : null
  );

  const { adminRouter, publicRouter } = createAnnouncementRoutes();
  const app = express();
  app.use(express.json());
  app.use((req, res, next) => {
    req.session = { userId: req.get("x-test-user") || null };
    next();
  });
  app.use("/announcements", publicRouter);
  app.use("/admin/announcements", adminRouter);
  app.use((error, req, res, next) => {
    res.status(500).json({ error: { message: error.message } });
  });
  const server = app.listen(0, "127.0.0.1");

  try {
    await new Promise((resolve, reject) => {
      server.once("listening", resolve);
      server.once("error", reject);
    });
    const baseUrl = `http://127.0.0.1:${server.address().port}`;
    const publicResponse = await fetch(`${baseUrl}/announcements`);
    assert.equal(publicResponse.status, 200);
    assert.deepEqual((await publicResponse.json()).announcements.map((item) => item.title), ["Gym notice"]);
    assert.equal(publicFilter.status, "published");
    assert.ok(publicFilter.displayStartAt.$lte instanceof Date);
    assert.ok(publicFilter.$or.some((condition) => Object.hasOwn(condition, "displayEndAt")));

    const unauthorizedResponse = await fetch(`${baseUrl}/admin/announcements`);
    assert.equal(unauthorizedResponse.status, 401);
    const memberResponse = await fetch(`${baseUrl}/admin/announcements`, {
      headers: { "x-test-user": memberId.toString() }
    });
    assert.equal(memberResponse.status, 403);

    const headers = {
      "Content-Type": "application/json",
      "x-test-user": adminId.toString()
    };
    const createResponse = await fetch(`${baseUrl}/admin/announcements`, {
      method: "POST",
      headers,
      body: JSON.stringify({
        title: "Planned promotion",
        message: "Use confirmed promotion details only.",
        type: "promotion",
        displayStartAt: startAt,
        status: "draft"
      })
    });
    assert.equal(createResponse.status, 201);
    const created = (await createResponse.json()).announcement;
    assert.equal(created.status, "draft");

    const publishResponse = await fetch(`${baseUrl}/admin/announcements/${created.id}`, {
      method: "PATCH",
      headers,
      body: JSON.stringify({ status: "published" })
    });
    assert.equal(publishResponse.status, 200);
    assert.equal((await publishResponse.json()).announcement.status, "published");
  } finally {
    server.close();
    User.findById = originalFindUser;
    Announcement.find = originalFind;
    Announcement.create = originalCreate;
    Announcement.findById = originalFindById;
  }
});
