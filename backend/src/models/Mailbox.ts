import mongoose, { Schema, Document } from 'mongoose';

export interface IMailbox extends Document {
  email: string;
  name?: string;
  provider: string;
  grantId: string;
  status: 'connected' | 'disconnected';
  dailyLimit: number;
  connectedAt: Date;
  disconnectedAt?: Date;
  createdAt: Date;
  updatedAt: Date;
}

const MailboxSchema = new Schema<IMailbox>(
  {
    email: { type: String, required: true, lowercase: true, trim: true },
    name: { type: String, trim: true },
    provider: { type: String, default: 'nylas' },
    grantId: { type: String, required: true, unique: true },
    status: { type: String, enum: ['connected', 'disconnected'], default: 'connected' },
    dailyLimit: { type: Number, default: 20 },
    connectedAt: { type: Date, default: Date.now },
    disconnectedAt: { type: Date },
  },
  { timestamps: true }
);

export const Mailbox = mongoose.model<IMailbox>('Mailbox', MailboxSchema);
