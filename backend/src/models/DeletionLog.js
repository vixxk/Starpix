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
    phoneNumber: {
      type: String,
      required: true,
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
      enum: ['web_app_token', 'web_otp', 'mobile_app_api', 'admin_panel'],
      default: 'web_otp',
    },
    ipAddress: {
      type: String,
      default: '',
    },
  },
  {
    timestamps: true,
  }
);

module.exports = mongoose.model('DeletionLog', deletionLogSchema);
