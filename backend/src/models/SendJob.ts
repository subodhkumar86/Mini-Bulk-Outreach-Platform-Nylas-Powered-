import mongoose, { Schema, Document, Types } from 'mongoose';

export type SendJobStatus = 'queued' | 'processing' | 'sent' | 'failed' | 'cancelled';

export interface ISendJob extends Document {
  campaignId: Types.ObjectId;
  prospectId: Types.ObjectId;
  mailboxId: Types.ObjectId;
  stepNumber: number;
  status: SendJobStatus;
  dueAt: Date;
  attempts: number;
  maxAttempts: number;
  lockedAt?: Date;
  workerId?: string;
  lastError?: string;
  cancelReason?: string;
  dryRun: boolean;
  providerMessageId?: string;
  providerThreadId?: string;
  sentAt?: Date;
  createdAt: Date;
  updatedAt: Date;
}

const SendJobSchema = new Schema<ISendJob>(
  {
    campaignId: { type: Schema.Types.ObjectId, ref: 'Campaign', required: true },
    prospectId: { type: Schema.Types.ObjectId, ref: 'Prospect', required: true },
    mailboxId: { type: Schema.Types.ObjectId, ref: 'Mailbox', required: true },
    stepNumber: { type: Number, required: true, min: 1 },
    status: {
      type: String,
      enum: ['queued', 'processing', 'sent', 'failed', 'cancelled'],
      default: 'queued',
    },
    dueAt: { type: Date, required: true },
    attempts: { type: Number, default: 0 },
    maxAttempts: { type: Number, default: 3 },
    lockedAt: { type: Date },
    workerId: { type: String },
    lastError: { type: String },
    cancelReason: { type: String },
    dryRun: { type: Boolean, default: false },
    providerMessageId: { type: String },
    providerThreadId: { type: String },
    sentAt: { type: Date },
  },
  { timestamps: true }
);

// Prevent duplicate scheduling for the same prospect & step in a campaign
SendJobSchema.index({ campaignId: 1, prospectId: 1, stepNumber: 1 }, { unique: true });
// Fast polling for due queued jobs
SendJobSchema.index({ status: 1, dueAt: 1 });

export const SendJob = mongoose.model<ISendJob>('SendJob', SendJobSchema);
