const ALLOWED_FIELDS = new Set([
  "title",
  "message",
  "type",
  "displayStartAt",
  "displayEndAt",
  "status"
]);
const ANNOUNCEMENT_TYPES = new Set(["announcement", "promotion", "closure"]);
const ANNOUNCEMENT_STATUSES = new Set(["draft", "published", "archived"]);

export class AnnouncementValidationError extends Error {}

function parseDate(value, label, { nullable = false } = {}) {
  if (nullable && (value === null || value === "")) return null;
  if (typeof value !== "string" || !/(?:Z|[+-]\d{2}:\d{2})$/.test(value)) {
    throw new AnnouncementValidationError(`${label} must be an ISO date with a timezone.`);
  }
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) {
    throw new AnnouncementValidationError(`${label} must be a valid date.`);
  }
  return date;
}

export function validateAnnouncementInput(body, { partial = false } = {}) {
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    throw new AnnouncementValidationError("Provide announcement details.");
  }
  for (const key of Object.keys(body)) {
    if (!ALLOWED_FIELDS.has(key)) {
      throw new AnnouncementValidationError(`Unsupported announcement field: ${key}.`);
    }
  }
  if (!partial && (!Object.hasOwn(body, "title") || !Object.hasOwn(body, "message") || !Object.hasOwn(body, "displayStartAt"))) {
    throw new AnnouncementValidationError("Title, message, and display start are required.");
  }

  const announcement = {};
  if (Object.hasOwn(body, "title")) {
    if (typeof body.title !== "string" || !body.title.trim() || body.title.trim().length > 120) {
      throw new AnnouncementValidationError("Title must be between 1 and 120 characters.");
    }
    announcement.title = body.title.trim();
  }
  if (Object.hasOwn(body, "message")) {
    if (typeof body.message !== "string" || !body.message.trim() || body.message.trim().length > 2000) {
      throw new AnnouncementValidationError("Message must be between 1 and 2000 characters.");
    }
    announcement.message = body.message.trim();
  }
  if (Object.hasOwn(body, "type")) {
    if (!ANNOUNCEMENT_TYPES.has(body.type)) {
      throw new AnnouncementValidationError("Choose announcement, promotion, or closure.");
    }
    announcement.type = body.type;
  }
  if (Object.hasOwn(body, "displayStartAt")) {
    announcement.displayStartAt = parseDate(body.displayStartAt, "Display start");
  }
  if (Object.hasOwn(body, "displayEndAt")) {
    announcement.displayEndAt = parseDate(body.displayEndAt, "Display end", { nullable: true });
  }
  if (Object.hasOwn(body, "status")) {
    if (!ANNOUNCEMENT_STATUSES.has(body.status)) {
      throw new AnnouncementValidationError("Choose draft, published, or archived status.");
    }
    announcement.status = body.status;
  }
  if (
    announcement.displayStartAt
    && announcement.displayEndAt
    && announcement.displayEndAt <= announcement.displayStartAt
  ) {
    throw new AnnouncementValidationError("Display end must be later than display start.");
  }

  return announcement;
}
