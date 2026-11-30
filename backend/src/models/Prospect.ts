import mongoose, { Schema, Document, Types } from 'mongoose';

export type ReplyClassification = 'INTERESTED' | 'NOT_INTERESTED' | 'OOO_AUTOMATED' | 'OTHER';

export interface IProspect extends Document {
  campaignId: Types.ObjectId;
  firstName: string;
  lastName: string;
  email: string;
  company: string;
  title: string;
  status: 'pending' | 'active' | 'replied' | 'completed' | 'failed' | 'paused';
  currentStep: number;
  lastThreadId?: string;
  lastMessageId?: string;
  repliedAt?: Date;
  replyClassification?: ReplyClassification;
  createdAt: Date;
  updatedAt: Date;
}

const ProspectSchema = new Schema<IProspect>(
  {
    campaignId: { type: Schema.Types.ObjectId, ref: 'Campaign', required: true, index: true },
    firstName: { type: String, default: '', trim: true },
    lastName: { type: String, default: '', trim: true },
    email: { type: String, required: true, lowercase: true, trim: true },
    company: { type: String, default: '', trim: true },
    title: { type: String, default: '', trim: true },
    status: {
      type: String,
      enum: ['pending', 'active', 'replied', 'completed', 'failed', 'paused'],
      default: 'pending',
    },
    currentStep: { type: Number, default: 0 },
    lastThreadId: { type: String },
    lastMessageId: { type: String },
    repliedAt: { type: Date },
    replyClassification: {
      type: String,
      enum: ['INTERESTED', 'NOT_INTERESTED', 'OOO_AUTOMATED', 'OTHER'],
    },
  },
  { timestamps: true }
);

ProspectSchema.index({ campaignId: 1, email: 1 }, { unique: true });

export const Prospect = mongoose.model<IProspect>('Prospect', ProspectSchema);
