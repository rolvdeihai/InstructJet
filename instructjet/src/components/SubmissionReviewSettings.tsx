'use client';

// Per-guide choice of how the AI reviews worker submissions: images (free
// text reading or AI vision) and whether videos (Google Drive links) are
// accepted, at which review depth. Costs come from the guide's budget.

import {
  IMAGE_MODES,
  IMAGE_VISION_BASE_TOKENS,
  IMAGE_VISION_PER_EXTRA_IMAGE,
  ImageReviewMode,
  MAX_VIDEO_SECONDS,
  VIDEO_MODES,
  VideoReviewMode,
} from '@/lib/review-pricing';

interface Props {
  videoMode: VideoReviewMode;
  onVideoModeChange: (mode: VideoReviewMode) => void;
  imageMode: ImageReviewMode;
  onImageModeChange: (mode: ImageReviewMode) => void;
  compact?: boolean;
}

export default function SubmissionReviewSettings({
  videoMode,
  onVideoModeChange,
  imageMode,
  onImageModeChange,
  compact = false,
}: Props) {
  const maxMinutes = MAX_VIDEO_SECONDS / 60;
  const selectedVideo = videoMode === 'off' ? null : VIDEO_MODES[videoMode];

  return (
    <div className={`space-y-2 ${compact ? 'text-sm' : ''}`}>
      <div className="flex flex-wrap items-center gap-2">
        <label htmlFor="video-review-mode" className="text-sm font-medium text-gray-700 whitespace-nowrap">
          🎬 Video submissions
        </label>
        <select
          id="video-review-mode"
          value={videoMode}
          onChange={(e) => onVideoModeChange(e.target.value as VideoReviewMode)}
          className="px-2 py-1 border rounded-lg text-sm max-w-full"
        >
          <option value="off">Off</option>
          {(Object.keys(VIDEO_MODES) as Array<keyof typeof VIDEO_MODES>).map((key) => (
            <option key={key} value={key}>
              {VIDEO_MODES[key].label} ({VIDEO_MODES[key].tokensPerMinute.toLocaleString()} tokens/min)
            </option>
          ))}
        </select>
      </div>
      {selectedVideo && (
        <p className="text-xs text-gray-500">
          {selectedVideo.description} Workers paste a Google Drive link (up to {maxMinutes} min). A {maxMinutes}-minute
          video uses {(selectedVideo.tokensPerMinute * maxMinutes).toLocaleString()} tokens from this guide&apos;s budget.
        </p>
      )}

      <div className="flex flex-wrap items-center gap-2">
        <label htmlFor="image-review-mode" className="text-sm font-medium text-gray-700 whitespace-nowrap">
          🖼️ Image review
        </label>
        <select
          id="image-review-mode"
          value={imageMode}
          onChange={(e) => onImageModeChange(e.target.value as ImageReviewMode)}
          className="px-2 py-1 border rounded-lg text-sm max-w-full"
        >
          <option value="ocr">{IMAGE_MODES.ocr.label}</option>
          <option value="vision">
            {IMAGE_MODES.vision.label} ({IMAGE_VISION_BASE_TOKENS.toLocaleString()} tokens per submission)
          </option>
        </select>
      </div>
      <p className="text-xs text-gray-500">
        {IMAGE_MODES[imageMode].description}
        {imageMode === 'vision' &&
          ` +${IMAGE_VISION_PER_EXTRA_IMAGE} tokens per extra image, from this guide's budget. If the budget runs out, images are read as text for free.`}
      </p>
    </div>
  );
}
