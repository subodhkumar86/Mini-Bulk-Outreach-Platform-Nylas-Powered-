import mongoose, { Schema, Document, Types } from 'mongoose';

export interface ISentMessage extends Document {
  campaignId: Types.ObjectId;
  prospectId: Types.ObjectId;
  mailboxId: Types.ObjectId;
  sendJobId: Types.ObjectId;
  stepNumber: number;
  toEmail: string;
  subject: string;
  body: string;
  providerMessageId: string;
  providerThreadId: string;
  dryRun: boolean;
  sentAt: Date;
}

const SentMessageSchema = new Schema<ISentMessage>(
  {
    campaignId: { type: Schema.Types.ObjectId, ref: 'Campaign', required: true, index: true },
    prospectId: { type: Schema.Types.ObjectId, ref: 'Prospect', required: true, index: true },
    mailboxId: { type: Schema.Types.ObjectId, ref: 'Mailbox', required: true },
    sendJobId: { type: Schema.Types.ObjectId, ref: 'SendJob', required: true, unique: true },
    stepNumber: { type: Number, required: true },
    toEmail: { type: String, required: true, lowercase: true, trim: true },
    subject: { type: String, required: true },
    body: { type: String, required: true },
    providerMessageId: { type: String, required: true, index: true },
    providerThreadId: { type: String, required: true, index: true },
    dryRun: { type: Boolean, default: false },
    sentAt: { type: Date, default: Date.now },
  },
  { timestamps: true }
);

export const SentMessage = mongoose.model<ISentMessage>('SentMessage', SentMessageSchema);
