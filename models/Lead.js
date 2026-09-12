const mongoose = require("mongoose");

const leadSchema = new mongoose.Schema(
  {
    name: {
      type: String,
      trim: true,
      default: "",
    },

    email: {
      type: String,
      required: true,
      lowercase: true,
      trim: true,
    },

    company: {
      type: String,
      trim: true,
      default: "",
    },

    status: {
      type: String,
      enum: ["pending", "sending", "sent", "failed", "replied", "unsubscribed"],
      default: "pending",
      index: true,
    },

    sentAt: {
      type: Date,
      default: null,
    },

    lastAttemptAt: {
      type: Date,
      default: null,
    },

    repliedAt: {
      type: Date,
      default: null,
    },

    retryCount: {
      type: Number,
      default: 0,
      min: 0,
    },

    lastError: {
      type: String,
      default: "",
    },
  },
  {
    timestamps: true,
  },
);

leadSchema.index({ email: 1 }, { unique: true });
leadSchema.index({ status: 1, createdAt: -1 });
leadSchema.index({ company: 1 });
leadSchema.index({ name: 1 });

module.exports = mongoose.model("Lead", leadSchema);
