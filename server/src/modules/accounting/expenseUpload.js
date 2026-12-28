import multer from "multer";
import { AccountingValidationError } from "./accounting.validation.js";

export const MAX_EXPENSE_RECEIPT_BYTES = 5 * 1024 * 1024;
const allowedTypes = new Set(["application/pdf", "image/jpeg", "image/png", "image/webp"]);

const upload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: MAX_EXPENSE_RECEIPT_BYTES,
    files: 1,
    fields: 8,
    parts: 9,
    fieldNameSize: 100,
    fieldSize: 2048
  },
  fileFilter(req, file, callback) {
    if (!allowedTypes.has(file.mimetype)) {
      callback(new AccountingValidationError("Upload a PDF, JPEG, PNG, or WebP receipt."));
      return;
    }
    callback(null, true);
  }
}).single("receipt");

export function receiveExpenseReceipt(req, res, next) {
  upload(req, res, (error) => {
    if (!error) return next();
    if (error instanceof multer.MulterError && error.code === "LIMIT_FILE_SIZE") {
      return res.status(413).json({
        error: { code: "RECEIPT_TOO_LARGE", message: "Receipts must be 5 MB or smaller." }
      });
    }
    if (error instanceof multer.MulterError) {
      return res.status(400).json({
        error: { code: "INVALID_RECEIPT_UPLOAD", message: "Upload one receipt using the receipt field." }
      });
    }
    if (error instanceof AccountingValidationError) {
      return res.status(400).json({ error: { code: "INVALID_RECEIPT", message: error.message } });
    }
    return next(error);
  });
}

export function parseExpenseReceipt(file) {
  if (!file) return null;
  const { buffer, mimetype } = file;
  const valid = mimetype === "application/pdf"
    ? buffer.length >= 5 && buffer.toString("ascii", 0, 5) === "%PDF-"
    : mimetype === "image/jpeg"
      ? buffer.length >= 3 && buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff
      : mimetype === "image/png"
        ? buffer.length >= 8 && buffer.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))
        : mimetype === "image/webp"
          ? buffer.length >= 12 && buffer.toString("ascii", 0, 4) === "RIFF" && buffer.toString("ascii", 8, 12) === "WEBP"
          : false;
  if (!valid) throw new AccountingValidationError("The uploaded receipt file does not match its declared type.");
  return { contentType: mimetype, data: buffer };
}

export function toExpenseReceiptBuffer(data) {
  if (Buffer.isBuffer(data)) return data;
  if (
    data &&
    Buffer.isBuffer(data.buffer) &&
    Number.isSafeInteger(data.position) &&
    data.position >= 0 &&
    data.position <= data.buffer.length
  ) {
    return data.buffer.subarray(0, data.position);
  }
  throw new TypeError("Stored receipt has an unsupported binary format.");
}
