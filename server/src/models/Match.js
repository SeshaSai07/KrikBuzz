import mongoose from 'mongoose';

export const MATCH_STATUSES = Object.freeze(['live', 'completed']);

const matchSchema = new mongoose.Schema(
  {
    matchId: {
      type: String,
      required: true,
      trim: true,
    },
    title: {
      type: String,
      required: true,
      trim: true,
    },
    teamA: {
      type: String,
      required: true,
      trim: true,
    },
    teamB: {
      type: String,
      required: true,
      trim: true,
    },
    status: {
      type: String,
      enum: MATCH_STATUSES,
      default: 'live',
      required: true,
    },
    currentInnings: {
      type: Number,
      enum: [1, 2],
      default: 1,
      required: true,
    },
    currentOver: {
      type: Number,
      default: 0,
      min: 0,
      required: true,
    },
    // Monotonic counter incremented atomically via findOneAndUpdate(..., { $inc: { lastSeq: 1 } }).
    lastSeq: {
      type: Number,
      default: 0,
      min: 0,
      required: true,
    },
    oversLimit: {
      type: Number,
      default: 20,
      min: 1,
      required: true,
    },
  },
  {
    timestamps: true,
    toJSON: {
      transform(_doc, ret) {
        ret.id = ret.matchId;
        delete ret._id;
        delete ret.__v;
        return ret;
      },
    },
  }
);

matchSchema.index({ matchId: 1 }, { unique: true });

export const Match = mongoose.models.Match || mongoose.model('Match', matchSchema);
