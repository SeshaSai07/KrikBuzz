import mongoose from 'mongoose';

const inningsSummarySchema = new mongoose.Schema(
  {
    matchId: {
      type: String,
      required: true,
      trim: true,
      index: true,
    },
    innings: {
      type: Number,
      required: true,
      enum: [1, 2],
    },
    summary: {
      type: String,
      required: true,
      trim: true,
    },
    highlights: {
      type: [String],
      required: true,
      validate: {
        validator: (arr) => Array.isArray(arr) && arr.length === 3,
        message: 'Innings summary must contain exactly 3 highlights',
      },
    },
    scoreSnapshot: {
      type: String,
      default: '',
      trim: true,
    },
    source: {
      type: String,
      enum: ['gemini', 'fallback'],
      default: 'fallback',
    },
    stats: {
      type: mongoose.Schema.Types.Mixed,
      default: null,
    },
  },
  {
    timestamps: { createdAt: true, updatedAt: true },
    toJSON: {
      transform(_doc, ret) {
        delete ret._id;
        delete ret.__v;
        return ret;
      },
    },
  }
);

// Guarantees idempotent once-per-innings summary persistence per match.
inningsSummarySchema.index({ matchId: 1, innings: 1 }, { unique: true });

export const InningsSummary =
  mongoose.models.InningsSummary || mongoose.model('InningsSummary', inningsSummarySchema);
