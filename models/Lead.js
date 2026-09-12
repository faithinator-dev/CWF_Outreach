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
    },

    sentAt: Date,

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

module.exports = mongoose.model("Lead", leadSchema);
