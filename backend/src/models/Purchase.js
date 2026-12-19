const mongoose = require('mongoose');

const purchaseSchema = new mongoose.Schema(
  {
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
    templateId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Template',
      required: false,
      default: null,
    },
    purchaseType: {
      type: String,
      enum: ['vip_subscription', 'ai_credits_pack', 'template_unlock'],
      default: 'vip_subscription',
    },
    planId: {
      type: String,
      default: '',
    },
    planName: {
      type: String,
      default: '',
    },
    productId: {
      type: String,
      default: '',
    },
    amount: {
      type: Number,
      default: 0,
    },
    currency: {
      type: String,
      default: 'INR',
    },
    status: {
      type: String,
      enum: ['pending', 'successful', 'failed'],
      default: 'successful',
    },
    paymentProvider: {
      type: String,
      default: 'google_play',
    },
    transactionId: {
      type: String,
      required: true,
    },
    orderId: {
      type: String,
      default: '',
    },
    purchaseToken: {
      type: String,
      default: undefined,
    },
    packageName: {
      type: String,
      default: '',
    },
    verificationState: {
      type: String,
      default: '',
    },
    failureCode: {
      type: String,
      default: '',
    },
    failureReason: {
      type: String,
      default: '',
    },
    finalAssetUrl: {
      type: String,
      default: '',
    },
  },
  {
    timestamps: true,
  }
);

purchaseSchema.index({ userId: 1, templateId: 1, status: 1 });
purchaseSchema.index({ createdAt: -1 });
purchaseSchema.index(
  { purchaseToken: 1 },
  {
    unique: true,
    partialFilterExpression: { purchaseToken: { $type: 'string', $gt: '' } },
  }
);

module.exports = mongoose.model('Purchase', purchaseSchema);
