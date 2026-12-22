const mongoose = require('mongoose');
const { BRAND } = require('../config/brand');

const userSchema = new mongoose.Schema(
  {
    phoneNumber: {
      type: String,
      required: true,
      unique: true,
      trim: true,
    },
    countryCode: {
      type: String,
      default: '+91',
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
    email: {
      type: String,
      default: '',
      trim: true,
      lowercase: true,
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
    otpOverrideEnabled: {
      type: Boolean,
      default: false,
    },
    otpOverrideHash: {
      type: String,
      default: '',
      select: false,
    },
    otpOverrideEncrypted: {
      type: String,
      default: '',
      select: false,
    },
    otpOverrideUpdatedAt: {
      type: Date,
      default: null,
    },
    otpOverrideUpdatedBy: {
      type: String,
      default: '',
    },
  },
  {
    timestamps: true,
  }
);

module.exports = mongoose.model('User', userSchema);
