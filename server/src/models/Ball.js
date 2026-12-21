import mongoose from 'mongoose';

const ballSchema = new mongoose.Schema(
  {
    matchId: {
      type: String,
      required: true,
      trim: true,
    },
    // Strictly monotonic per-match delivery sequence number (>= 1).
    seq: {
      type: Number,
      required: true,
      min: 1,
    },
    innings: {
      type: Number,
      enum: [1, 2],
      required: true,
    },
    // Zero-based over number (e.g., 0 for the first over).
    over: {
      type: Number,
      required: true,
      min: 0,
    },
    // Legal ball position within the over (1-6). Null for illegal deliveries (wides/no-balls).
    ballInOver: {
      type: Number,
      min: 1,
      max: 6,
      default: null,
    },
    isLegal: {
      type: Boolean,
      required: true,
      default: true,
    },
    runs: {
      type: Number,
      required: true,
      min: 0,
      default: 0,
    },
    extras: {
      type: Number,
      required: true,
      min: 0,
      default: 0,
    },
    totalRuns: {
      type: Number,
      required: true,
      min: 0,
    },
    isWicket: {
      type: Boolean,
      required: true,
      default: false,
    },
    wicketType: {
      type: String,
      default: null,
    },
    batsman: {
      type: String,
      required: true,
      trim: true,
    },
    bowler: {
      type: String,
      required: true,
      trim: true,
    },
    commentary: {
      type: String,
      default: '',
    },
    timestamp: {
      type: Date,
      required: true,
      default: Date.now,
    },
  },
  {
    toJSON: {
      transform(_doc, ret) {
        delete ret._id;
        delete ret.__v;
        return ret;
      },
    },
  }
);

// Guarantees strictly ordered replay (seq > since) and prevents duplicate writes on restarts.
ballSchema.index({ matchId: 1, seq: 1 }, { unique: true });

export const Ball = mongoose.models.Ball || mongoose.model('Ball', ballSchema);
