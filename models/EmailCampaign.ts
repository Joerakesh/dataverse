import { Schema, models, model } from "mongoose";

const EmailCampaignRecipientSchema = new Schema({
  email: { type: String, required: true, lowercase: true, trim: true },
  participantName: { type: String, default: "" },
  status: { type: String, enum: ["sent", "failed"], required: true },
  messageId: { type: String, default: "" },
  error: { type: String, default: "" },
}, { _id: false });

const EmailCampaignSchema = new Schema({
  eventSlug: { type: String, default: "" },
  eventName: { type: String, default: "Manual recipients" },
  subject: { type: String, required: true, maxlength: 200 },
  status: { type: String, enum: ["sending", "completed", "partial", "failed"], default: "sending" },
  recipients: { type: [EmailCampaignRecipientSchema], default: [] },
  totalRecipients: { type: Number, default: 0 },
  sentCount: { type: Number, default: 0 },
  failedCount: { type: Number, default: 0 },
  attachments: [{ filename: String, contentType: String, size: Number }],
  createdBy: { type: String, default: "" },
  completedAt: { type: Date, default: null },
}, { timestamps: true });

EmailCampaignSchema.index({ createdAt: -1 });

export default models.EmailCampaign || model("EmailCampaign", EmailCampaignSchema);
