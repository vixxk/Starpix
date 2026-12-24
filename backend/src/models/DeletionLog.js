const mongoose = require('mongoose');
const { BRAND } = require('../config/brand');

const deletionLogSchema = new mongoose.Schema(
  {
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
    },
    userName: {
      type: String,
      default: () => BRAND.defaultUserName, // BRAND_SWITCH: Starpix User <-> StatusPix User
    },
    email: {
      type: String,
      required: true,
      trim: true,
      lowercase: true,
    },
    reason: {
      type: String,
      default: 'No longer using the app',
    },
    details: {
      type: String,
      default: '',
    },
    deletedVia: {
      type: String,
      enum: ['web_app_token', 'web_google', 'mobile_app_api', 'admin_panel'],
      default: 'web_google',
    },
  },
  {
    timestamps: true,
  }
);

module.exports = mongoose.model('DeletionLog', deletionLogSchema);
