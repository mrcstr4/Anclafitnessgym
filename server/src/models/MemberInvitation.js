import mongoose from "mongoose";

const memberInvitationSchema = new mongoose.Schema({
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
  tokenHash: {
    type: String,
    required: true,
    unique: true
  },
  expiresAt: {
    type: Date,
    required: true
  },
  createdBy: {
    type: mongoose.Schema.Types.ObjectId,
    ref: "User",
    required: true
  }
}, {
  timestamps: true
});

memberInvitationSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

export const MemberInvitation = mongoose.model("MemberInvitation", memberInvitationSchema);
