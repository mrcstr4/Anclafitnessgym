import multer from "multer";
import { PaymentRequestValidationError } from "./payment.validation.js";

export const MAX_PROOF_IMAGE_BYTES = 5 * 1024 * 1024;
const allowedTypes = new Set(["image/jpeg", "image/png", "image/webp"]);

const upload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: MAX_PROOF_IMAGE_BYTES,
    files: 1,
    fields: 2,
    parts: 3,
    fieldNameSize: 100,
    fieldSize: 2048
  },
  fileFilter(req, file, callback) {
    if (!allowedTypes.has(file.mimetype)) {
      callback(new PaymentRequestValidationError("Upload a JPEG, PNG, or WebP transaction image."));
      return;
    }
    callback(null, true);
  }
}).single("proofImage");

export function receivePaymentProof(req, res, next) {
  upload(req, res, (error) => {
    if (!error) return next();
    if (error instanceof multer.MulterError && error.code === "LIMIT_FILE_SIZE") {
      return res.status(413).json({
        error: { code: "PROOF_IMAGE_TOO_LARGE", message: "Transaction images must be 5 MB or smaller." }
      });
    }
    if (error instanceof multer.MulterError) {
      return res.status(400).json({
        error: { code: "INVALID_PROOF_IMAGE_UPLOAD", message: "Upload one transaction image using the proof image field." }
      });
    }
    if (error instanceof PaymentRequestValidationError) {
      return res.status(400).json({ error: { code: "INVALID_PROOF_IMAGE", message: error.message } });
    }
    return next(error);
  });
}

function matchesImageSignature(file) {
  const { buffer, mimetype } = file;
  if (mimetype === "image/jpeg") {
    return buffer.length >= 3 && buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff;
  }
  if (mimetype === "image/png") {
    return buffer.length >= 8 && buffer.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]));
  }
  if (mimetype === "image/webp") {
    return buffer.length >= 12 && buffer.toString("ascii", 0, 4) === "RIFF" && buffer.toString("ascii", 8, 12) === "WEBP";
  }
  return false;
}

export function parsePaymentProof(file) {
  if (!file) return null;
  if (!matchesImageSignature(file)) {
    throw new PaymentRequestValidationError("The uploaded file is not a valid JPEG, PNG, or WebP image.");
  }
  return { contentType: file.mimetype, data: file.buffer };
}

export function toPaymentProofBuffer(data) {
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
  throw new TypeError("Stored transaction proof has an unsupported binary format.");
}
