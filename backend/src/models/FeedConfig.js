const mongoose = require('mongoose');

const feedConfigSchema = new mongoose.Schema(
  {
    feedKey: {
      type: String,
      enum: ['templates', 'ai_video'],
      required: true,
      unique: true,
      index: true,
    },
    isActive: {
      type: Boolean,
      default: false,
    },
    topCount: {
      type: Number,
      default: 5,
      min: 1,
      max: 50,
    },
    itemIds: [
      {
        type: mongoose.Schema.Types.ObjectId,
      },
    ],
    updatedBy: {
      type: String,
      default: '',
    },
  },
  {
    timestamps: true,
  }
);

module.exports = mongoose.model('FeedConfig', feedConfigSchema);

