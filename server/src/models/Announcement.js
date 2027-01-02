import mongoose from "mongoose";

const announcementSchema = new mongoose.Schema({
  title: {
    type: String,
    required: true,
    trim: true,
    maxlength: 120
  },
  message: {
    type: String,
    required: true,
    trim: true,
    maxlength: 2000
  },
  type: {
    type: String,
    enum: ["announcement", "promotion", "closure"],
    default: "announcement"
  },
  displayStartAt: {
    type: Date,
    required: true
  },
  displayEndAt: {
    type: Date,
    default: null
  },
  status: {
    type: String,
    enum: ["draft", "published", "archived"],
    default: "draft"
  }
}, {
  timestamps: true
});

announcementSchema.pre("validate", function validateDisplayWindow() {
  if (this.displayEndAt && this.displayStartAt && this.displayEndAt <= this.displayStartAt) {
    this.invalidate("displayEndAt", "Display end must be later than display start.");
  }
});

announcementSchema.index({ status: 1, displayEndAt: 1, displayStartAt: 1 });

export const Announcement = mongoose.model("Announcement", announcementSchema);
