import mongoose from "mongoose";

const emailChangeSchema = new mongoose.Schema({
  userId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: "User",
    required: true
  },
  newEmail: {
    type: String,
    required: true
  },
  tokenHash: {
    type: String,
    required: true,
    unique: true
  },
  expiresAt: {
    type: Date,
    required: true
  }
}, {
  timestamps: true
});

emailChangeSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

export const EmailChange = mongoose.model("EmailChange", emailChangeSchema);