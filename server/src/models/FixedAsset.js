import mongoose from "mongoose";

const fixedAssetSchema = new mongoose.Schema({
  name: {
    type: String,
    required: true,
    trim: true,
    maxlength: 120
  },
  description: {
    type: String,
    trim: true,
    maxlength: 300,
    default: ""
  },
  purchaseDate: {
    type: Date,
    required: true,
    index: true
  },
  costCents: {
    type: Number,
    required: true,
    min: 1,
    validate: Number.isSafeInteger
  },
  assetAccountId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: "ChartOfAccount",
    required: true
  },
  creditAccountId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: "ChartOfAccount",
    required: true
  },
  journalEntryId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: "JournalEntry",
    required: true,
    unique: true
  },
  createdBy: {
    type: mongoose.Schema.Types.ObjectId,
    ref: "User",
    default: null
  }
}, {
  timestamps: true
});

fixedAssetSchema.index({ purchaseDate: -1, createdAt: -1 });

export const FixedAsset = mongoose.model("FixedAsset", fixedAssetSchema);
