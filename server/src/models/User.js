import mongoose from "mongoose";

const userSchema = new mongoose.Schema({
  fullName: {
    type: String,
    required: true,
    trim: true,
    maxlength: 100
  },
  email: {
    type: String,
    required: true,
    unique: true,
    lowercase: true,
    trim: true,
    maxlength: 254
  },
  passwordHash: {
    type: String,
    required: true,
    select: false
  },
  role: {
    type: String,
    enum: ["admin", "member"],
    default: "member"
  },
  status: {
    type: String,
    enum: ["active", "disabled"],
    default: "active"
  },
  authVersion: {
    type: Number,
    default: 0,
    min: 0
  },
  emailVerifiedAt: {
    type: Date,
    default: null
  },
  emailVerificationRequired: {
    type: Boolean,
    default: false
  },
  emailVerificationExpiresAt: {
    type: Date,
    default: null
  },
  googleId: {
    type: String,
    default: null,
    index: true
  },
  passwordResetExpiresAt: {
    type: Date,
    default: null
  }
}, {
  timestamps: true
});

userSchema.index({ emailVerificationExpiresAt: 1 }, { expireAfterSeconds: 0 });

export const User = mongoose.model("User", userSchema);
