import mongoose from 'mongoose';

const askQuerySchema = new mongoose.Schema(
  {
    matchId: {
      type: String,
      required: true,
      trim: true,
      index: true,
    },
    userId: {
      type: String,
      default: null,
      trim: true,
    },
    question: {
      type: String,
      required: true,
      trim: true,
      maxlength: 400,
    },
    answer: {
      type: String,
      required: true,
      trim: true,
      maxlength: 2000,
    },
    isRefusal: {
      type: Boolean,
      default: false,
    },
    createdAt: {
      type: Date,
      default: Date.now,
    },
  },
  {
    versionKey: false,
    toJSON: {
      transform(_doc, ret) {
        ret.id = String(ret._id);
        delete ret._id;
        return ret;
      },
    },
  }
);

askQuerySchema.index({ matchId: 1, createdAt: -1 });

export const AskQuery = mongoose.models.AskQuery || mongoose.model('AskQuery', askQuerySchema);
