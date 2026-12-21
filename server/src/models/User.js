import mongoose from 'mongoose';

export const USER_ROLES = Object.freeze(['fan', 'admin']);

const userSchema = new mongoose.Schema(
  {
    name: {
      type: String,
      required: true,
      trim: true,
      minlength: 1,
      maxlength: 100,
    },
    email: {
      type: String,
      required: true,
      lowercase: true,
      trim: true,
    },
    passwordHash: {
      type: String,
      required: true,
      // Exclude from default queries so password hashes are never accidentally leaked.
      select: false,
    },
    role: {
      type: String,
      enum: USER_ROLES,
      default: 'fan',
      required: true,
    },
  },
  {
    timestamps: true,
    toJSON: {
      transform(_doc, ret) {
        ret.id = String(ret._id);
        delete ret._id;
        delete ret.__v;
        delete ret.passwordHash;
        return ret;
      },
    },
  }
);

// Explicit unique index on normalized email for race-safe duplicate prevention.
userSchema.index({ email: 1 }, { unique: true });

export const User = mongoose.models.User || mongoose.model('User', userSchema);
