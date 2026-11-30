import mongoose, { Schema, Document, Types } from 'mongoose';
import type { ReplyClassification } from './Prospect.js';

export interface IInboundReply extends Document {
  campaignId: Types.ObjectId;
  prospectId: Types.ObjectId;
  mailboxId?: Types.ObjectId;
  matchedStepNumber?: number;
  providerMessageId: string;
  providerThreadId?: string;
  webhookEventId?: string;
  fromEmail: string;
  fromName?: string;
  toEmail?: string;
  subject: string;
  body: string;
  snippet?: string;
  classification: ReplyClassification;
  classificationSource: 'rule' | 'openai' | 'fallback';
  receivedAt: Date;
}

const InboundReplySchema = new Schema<IInboundReply>(
  {
    campaignId: { type: Schema.Types.ObjectId, ref: 'Campaign', required: true, index: true },
    prospectId: { type: Schema.Types.ObjectId, ref: 'Prospect', required: true, index: true },
    mailboxId: { type: Schema.Types.ObjectId, ref: 'Mailbox' },
    matchedStepNumber: { type: Number },
    providerMessageId: { type: String, required: true, unique: true },
    providerThreadId: { type: String, index: true },
    webhookEventId: { type: String, index: true },
    fromEmail: { type: String, required: true, lowercase: true, trim: true },
    fromName: { type: String, trim: true },
    toEmail: { type: String, lowercase: true, trim: true },
    subject: { type: String, default: '' },
    body: { type: String, default: '' },
    snippet: { type: String, default: '' },
    classification: {
      type: String,
      enum: ['INTERESTED', 'NOT_INTERESTED', 'OOO_AUTOMATED', 'OTHER'],
      required: true,
    },
    classificationSource: {
      type: String,
      enum: ['rule', 'openai', 'fallback'],
      default: 'rule',
    },
    receivedAt: { type: Date, default: Date.now },
  },
  { timestamps: true }
);

export const InboundReply = mongoose.model<IInboundReply>('InboundReply', InboundReplySchema);
