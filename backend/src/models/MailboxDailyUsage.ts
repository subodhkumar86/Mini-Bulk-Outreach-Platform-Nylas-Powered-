import mongoose, { Schema, Document, Types } from 'mongoose';

export interface IMailboxDailyUsage extends Document {
  mailboxId: Types.ObjectId;
  dateUtc: string; // YYYY-MM-DD in UTC
  count: number;
  updatedAt: Date;
}

const MailboxDailyUsageSchema = new Schema<IMailboxDailyUsage>(
  {
    mailboxId: { type: Schema.Types.ObjectId, ref: 'Mailbox', required: true },
    dateUtc: { type: String, required: true },
    count: { type: Number, default: 0 },
  },
  { timestamps: true }
);

MailboxDailyUsageSchema.index({ mailboxId: 1, dateUtc: 1 }, { unique: true });

export const MailboxDailyUsage = mongoose.model<IMailboxDailyUsage>(
  'MailboxDailyUsage',
  MailboxDailyUsageSchema
);
