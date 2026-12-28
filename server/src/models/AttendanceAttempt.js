import mongoose from "mongoose";

const attendanceAttemptSchema = new mongoose.Schema({
  memberId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: "User",
    required: true,
    index: true
  },
  source: {
    type: String,
    enum: ["member_scan", "admin_scan"],
    required: true
  },
  scannedBy: {
    type: mongoose.Schema.Types.ObjectId,
    ref: "User",
    default: null
  },
  reason: {
    type: String,
    enum: ["no_active_membership", "duplicate_check_in"],
    required: true
  },
  attemptedAt: {
    type: Date,
    required: true
  }
}, {
  timestamps: true
});

attendanceAttemptSchema.index({ attemptedAt: -1 });
attendanceAttemptSchema.index({ memberId: 1, attemptedAt: -1 });

export const AttendanceAttempt = mongoose.model("AttendanceAttempt", attendanceAttemptSchema);
