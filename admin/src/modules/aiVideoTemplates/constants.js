export const DEFAULT_PROMPT = 'High-quality ultra-realistic 8k AI face swap. Swap ONLY the facial identity, skin texture, expression, and features from user image onto target media face. Keep all original clothing, garments, outfit, body, hairstyle, background, lighting, and pose from target media 100% identical, unchanged, and untouched. Do not alter any clothes or attire. Zero distortion.';

export const IMAGE_AI_MODELS = [
  { value: '', label: 'Auto — Best Quality (Nano Banana Pro 2K)' },
  { value: 'fal-ai/nano-banana-pro/edit', label: 'Nano Banana Pro — Best Likeness & Multi-Face (2K)' },
  { value: 'google/nano-banana-2.1/edit', label: 'Nano Banana 2.1 — Fast High Quality' },
  { value: 'fal-ai/face-swap', label: 'Standard Face Swap (Lightweight Fallback)' },
];

export const VIDEO_AI_MODELS = [
  { value: '', label: 'Auto — Best Quality (MiniMax H3 Max Recast)' },
  { value: 'minimax/h3-max/recast', label: 'MiniMax H3 Max Recast — Best Tracking & Audio' },
  { value: 'fal-ai/recast-pro', label: 'Recast Pro — Flagship 1–2 Person (Highest Cost)' },
  { value: 'fal-ai/pixverse/swap', label: 'PixVerse Swap — Fast Single-Person 720p' },
  { value: 'fal-ai/wan/v2.2-14b/animate/replace', label: 'Wan 2.2 Animate Replace — Backup w/ Audio Remux' },
];

export const initialForm = {
  title: '',
  titleTranslations: {},
  category: "Retro 80's",
  mediaType: 'video',
  requiredPhotos: 1,
  videoUrl: '',
  thumbnailUrl: '',
  durationSeconds: 10,
  creditsRequired: 0,
  prompt: DEFAULT_PROMPT,
  aiModel: '',
  sortOrder: 0,
  isActive: true,
  uses: 0,
  views: 0,
};
