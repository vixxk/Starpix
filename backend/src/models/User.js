const mongoose = require('mongoose');
const { BRAND } = require('../config/brand');

const userSchema = new mongoose.Schema(
  {
    googleId: {
      type: String,
      trim: true,
    },
    email: {
      type: String,
      required: true,
      unique: true,
      trim: true,
      lowercase: true,
    },
    authProvider: {
      type: String,
      enum: ['google', 'admin'],
      default: 'google',
    },
    name: {
      type: String,
      default: () => BRAND.defaultUserName, // BRAND_SWITCH: Starpix User <-> StatusPix User
      trim: true,
    },
    profilePhoto: {
      type: String,
      default: '',
    },
    isPremium: {
      type: Boolean,
      default: false,
    },
    credits: {
      type: Number,
      default: 0,
    },
    subscriptionStatus: {
      type: String,
      enum: ['none', 'active', 'expired', 'cancelled'],
      default: 'none',
    },
    subscriptionPlan: {
      type: String,
      default: '',
    },
    subscriptionExpiresAt: {
      type: Date,
      default: null,
    },
    subscriptionDurationDays: {
      type: Number,
      default: 0,
    },
    vipGrantedBy: {
      type: String,
      enum: ['none', 'admin', 'purchase'],
      default: 'none',
    },
    favorites: [
      {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'Template',
      },
    ],
    lastLoginAt: {
      type: Date,
      default: Date.now,
    },
    isDeleted: {
      type: Boolean,
      default: false,
    },
    deletedAt: {
      type: Date,
      default: null,
    },
    deletionReason: {
      type: String,
      default: '',
    },
    createdByAdmin: {
      type: Boolean,
      default: false,
    },
  },
  {
    timestamps: true,
  }
);

userSchema.index(
  { googleId: 1 },
  {
    unique: true,
    partialFilterExpression: { googleId: { $type: 'string' } },
  }
);

module.exports = mongoose.model('User', userSchema);
