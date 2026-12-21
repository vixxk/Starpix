const mongoose = require('mongoose');

const aiGenerationJobSchema = new mongoose.Schema(
  {
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
    templateId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'AIVideoTemplate',
      default: null,
    },
    templateTitle: {
      type: String,
      default: 'AI Face Swap',
    },
    mediaType: {
      type: String,
      enum: ['video', 'image'],
      default: 'image',
    },
    status: {
      type: String,
      enum: ['queued', 'processing', 'completed', 'failed', 'cancelled'],
      default: 'queued',
      index: true,
    },
    stage: {
      type: String,
      default: 'queued',
    },
    progress: {
      type: Number,
      default: 5,
      min: 0,
      max: 100,
    },
    provider: {
      type: String,
      default: 'fal',
    },
    falEndpoint: {
      type: String,
      default: '',
    },
    falRequestId: {
      type: String,
      default: '',
      index: true,
    },
    falStatusUrl: {
      type: String,
      default: '',
    },
    falResponseUrl: {
      type: String,
      default: '',
    },
    falCancelUrl: {
      type: String,
      default: '',
    },
    // Multi-stage pipeline & automatic fallback tracking
    jobPhase: {
      type: String,
      enum: ['standard', 'video_keyframe_prep', 'video_swap'],
      default: 'standard',
    },
    fallbackEndpoints: {
      type: [String],
      default: [],
    },
    attemptedEndpoints: {
      type: [String],
      default: [],
    },
    preparedKeyframeUrl: {
      type: String,
      default: '',
    },
    keyframeSeconds: {
      type: Number,
      default: 0,
    },
    usedKeyframePreswap: {
      type: Boolean,
      default: false,
    },
    customPrompt: {
      type: String,
      default: '',
    },
    modelResolution: {
      type: String,
      default: '',
    },
    // Multi-face sequential swap state (fallback image swapper with 2+ faces)
    pendingFaces: {
      type: [String],
      default: [],
    },
    completedFaceSwaps: {
      type: Number,
      default: 0,
    },
    totalFaceSwaps: {
      type: Number,
      default: 1,
    },
    userFaceUrls: {
      type: [String],
      default: [],
    },
    targetMediaUrl: {
      type: String,
      default: '',
    },
    creditsCharged: {
      type: Number,
      default: 0,
    },
    creditsRefunded: {
      type: Boolean,
      default: false,
    },
    resultUrl: {
      type: String,
      default: '',
    },
    s3Key: {
      type: String,
      default: '',
    },
    creationId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Creation',
      default: null,
    },
    errorCode: {
      type: String,
      default: '',
    },
    errorMessage: {
      type: String,
      default: '',
    },
    lastProviderError: {
      type: String,
      default: '',
    },
    completedAt: {
      type: Date,
      default: null,
    },
  },
  {
    timestamps: true,
  }
);

aiGenerationJobSchema.index({ userId: 1, createdAt: -1 });

module.exports = mongoose.model('AIGenerationJob', aiGenerationJobSchema);

