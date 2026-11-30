import mongoose, { Schema, Document, Types } from 'mongoose';

export interface ICampaignStep {
  stepNumber: number;
  delayMinutes: number;
  subject: string;
  body: string;
}

export interface ICampaign extends Document {
  name: string;
  mailboxId: Types.ObjectId;
  status: 'draft' | 'active' | 'paused' | 'completed';
  steps: ICampaignStep[];
  activatedAt?: Date;
  createdAt: Date;
  updatedAt: Date;
}

const CampaignStepSchema = new Schema<ICampaignStep>(
  {
    stepNumber: { type: Number, required: true, min: 1 },
    delayMinutes: { type: Number, required: true, min: 0 },
    subject: { type: String, required: true },
    body: { type: String, required: true },
  },
  { _id: false }
);

const CampaignSchema = new Schema<ICampaign>(
  {
    name: { type: String, required: true, trim: true },
    mailboxId: { type: Schema.Types.ObjectId, ref: 'Mailbox', required: true },
    status: {
      type: String,
      enum: ['draft', 'active', 'paused', 'completed'],
      default: 'draft',
    },
    steps: {
      type: [CampaignStepSchema],
      validate: {
        validator: (v: ICampaignStep[]) => Array.isArray(v) && v.length >= 2,
        message: 'Campaign must have at least 2 steps',
      },
    },
    activatedAt: { type: Date },
  },
  { timestamps: true }
);

export const Campaign = mongoose.model<ICampaign>('Campaign', CampaignSchema);
