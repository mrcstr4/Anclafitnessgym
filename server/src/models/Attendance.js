import mongoose from "mongoose";

const attendanceSchema = new mongoose.Schema({
  memberId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: "User",
    required: true,
    index: true
  },
  subscriptionId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: "Subscription",
    required: true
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
  checkedInAt: {
    type: Date,
    required: true
  },
  manilaDayKey: {
    type: String,
    required: true,
    index: true
  }
}, {
  timestamps: true
});

attendanceSchema.index({ memberId: 1, checkedInAt: -1 });
attendanceSchema.index({ checkedInAt: -1 });
attendanceSchema.index({ memberId: 1, manilaDayKey: 1 }, { unique: true });

export const Attendance = mongoose.model("Attendance", attendanceSchema);
