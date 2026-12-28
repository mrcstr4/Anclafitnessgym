import mongoose from "mongoose";

const journalLineSchema = new mongoose.Schema({
  accountId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: "ChartOfAccount",
    required: true
  },
  description: {
    type: String,
    trim: true,
    maxlength: 200,
    default: ""
  },
  debitCents: {
    type: Number,
    min: 0,
    default: 0,
    validate: Number.isSafeInteger
  },
  creditCents: {
    type: Number,
    min: 0,
    default: 0,
    validate: Number.isSafeInteger
  }
}, { _id: false });

journalLineSchema.pre("validate", function validateOneSidedLine() {
  if ((this.debitCents > 0) === (this.creditCents > 0)) {
    this.invalidate("debitCents", "A journal line must have either a debit or a credit, but not both.");
  }
});

const journalEntrySchema = new mongoose.Schema({
  entryDate: {
    type: Date,
    required: true,
    index: true
  },
  memo: {
    type: String,
    required: true,
    trim: true,
    maxlength: 500
  },
  lines: {
    type: [journalLineSchema],
    required: true,
    validate: {
      validator: (lines) => lines.length >= 2 && lines.length <= 100,
      message: "A journal entry must contain between 2 and 100 lines."
    }
  },
  status: {
    type: String,
    enum: ["draft", "posted"],
    default: "draft",
    required: true
  },
  source: {
    type: String,
    enum: ["manual", "payment", "daily_pass", "expense", "capital", "opening_balance", "reversal", "demo"],
    default: "manual",
    required: true
  },
  dataset: {
    type: String,
    enum: ["operational", "demo"],
    default: "operational",
    required: true
  },
  sourceKey: {
    type: String,
    trim: true,
    default: null
  },
  createdBy: {
    type: mongoose.Schema.Types.ObjectId,
    ref: "User",
    default: null
  },
  postedBy: {
    type: mongoose.Schema.Types.ObjectId,
    ref: "User",
    default: null
  },
  postedAt: {
    type: Date,
    default: null
  },
  reversalOf: {
    type: mongoose.Schema.Types.ObjectId,
    ref: "JournalEntry",
    default: null
  }
}, {
  timestamps: true
});

journalEntrySchema.pre("validate", function validatePostedEntry() {
  if (this.status !== "posted") return;
  const debitCents = this.lines.reduce((sum, line) => sum + line.debitCents, 0);
  const creditCents = this.lines.reduce((sum, line) => sum + line.creditCents, 0);
  if (!Number.isSafeInteger(debitCents) || !Number.isSafeInteger(creditCents) || debitCents <= 0 || debitCents !== creditCents) {
    this.invalidate("lines", "A posted journal entry must have equal, positive debit and credit totals.");
  }
  if (!this.postedAt) {
    this.invalidate("postedAt", "A posted journal entry must have a posting date.");
  }
});

journalEntrySchema.pre("save", async function preventPostedEntryChanges() {
  if (this.isNew || !this.isModified()) return;
  const existing = await this.constructor.findById(this._id).select("status").lean();
  if (existing?.status === "posted") {
    throw new Error("Posted journal entries are immutable; create a reversal entry instead.");
  }
});

async function preventPostedQueryMutation() {
  const existing = await this.model.findOne({
    ...this.getFilter(),
    status: "posted"
  }).select("_id").lean();
  if (!existing) return;
  const update = this.getUpdate() || {};
  const isInsertOnlyUpsert = this.getOptions().upsert
    && Object.keys(update).length === 1
    && Object.prototype.hasOwnProperty.call(update, "$setOnInsert");
  if (!isInsertOnlyUpsert) {
    throw new Error("Posted journal entries are immutable; create a reversal entry instead.");
  }
}

journalEntrySchema.pre([
  "updateOne",
  "updateMany",
  "findOneAndUpdate",
  "replaceOne",
  "deleteOne",
  "deleteMany",
  "findOneAndDelete"
], preventPostedQueryMutation);

journalEntrySchema.index({ dataset: 1, entryDate: -1, status: 1 });
journalEntrySchema.index(
  { dataset: 1, sourceKey: 1 },
  { unique: true, partialFilterExpression: { sourceKey: { $type: "string" } } }
);
journalEntrySchema.index(
  { dataset: 1, reversalOf: 1 },
  { unique: true, partialFilterExpression: { reversalOf: { $type: "objectId" } } }
);

export const JournalEntry = mongoose.model("JournalEntry", journalEntrySchema);
