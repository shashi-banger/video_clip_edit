import React, { useState, useEffect, useRef } from 'react';
import Hls from 'hls.js';
import { ClipWithId } from './types';
import { SAMPLE_DATA } from './data';
import ClipViewPanel from './components/ClipViewPanel';
import ClipEditPanel from './components/ClipEditPanel';
import CompositionPreviewPanel from './components/CompositionPreviewPanel';
import Toast from './components/Toast';

interface ToastMessage {
  id: number;
  message: string;
  type: 'error' | 'success' | 'info';
}

const App: React.FC = () => {
  // Convert input data to clips with IDs
  const [clips, setClips] = useState<ClipWithId[]>(() =>
    SAMPLE_DATA.clip_timestamps.map((clip, index) => ({
      ...clip,
      id: index,
    }))
  );

  const [selectedClipId, setSelectedClipId] = useState(0);
  const [videoDuration, setVideoDuration] = useState(0);
  const [frameRate, setFrameRate] = useState<number | null>(null);
  const [toasts, setToasts] = useState<ToastMessage[]>([]);
  const [compositionResetTrigger, setCompositionResetTrigger] = useState(0);

  const metadataVideoRef = useRef<HTMLVideoElement>(null);
  const hlsMetadataRef = useRef<Hls | null>(null);
  const toastIdCounter = useRef(0);

  // Detect video metadata (duration and frame rate)
  useEffect(() => {
    const video = metadataVideoRef.current;
    if (!video) return;

    if (Hls.isSupported()) {
      const hls = new Hls();
      hls.loadSource(SAMPLE_DATA.input_url);
      hls.attachMedia(video);
      hlsMetadataRef.current = hls;

      hls.on(Hls.Events.MANIFEST_PARSED, () => {
        // Video duration
        video.addEventListener('loadedmetadata', () => {
          setVideoDuration(video.duration);

          // Default frame rate (frame rate detection from HLS is complex)
          // In production, you might want to parse the m3u8 manifest
          setFrameRate(30); // Default to 30fps
        });
      });
    } else if (video.canPlayType('application/vnd.apple.mpegurl')) {
      video.src = SAMPLE_DATA.input_url;
      video.addEventListener('loadedmetadata', () => {
        setVideoDuration(video.duration);
        setFrameRate(30); // Default fallback
      });
    }

    return () => {
      if (hlsMetadataRef.current) {
        hlsMetadataRef.current.destroy();
        hlsMetadataRef.current = null;
      }
    };
  }, []);

  const handleClipUpdate = (id: number, updates: Partial<ClipWithId>) => {
    setClips((prevClips) =>
      prevClips.map((clip) =>
        clip.id === id ? { ...clip, ...updates } : clip
      )
    );
    // Reset composition preview when any clip is edited
    setCompositionResetTrigger((prev) => prev + 1);
  };

  const handleToggleComposition = (id: number) => {
    setClips((prevClips) =>
      prevClips.map((clip) =>
        clip.id === id
          ? { ...clip, selectedForComposition: !clip.selectedForComposition }
          : clip
      )
    );
    // Reset composition preview when selection changes
    setCompositionResetTrigger((prev) => prev + 1);
  };

  const showToast = (message: string, type: 'error' | 'success' | 'info' = 'error') => {
    const id = toastIdCounter.current++;
    setToasts((prev) => [...prev, { id, message, type }]);
  };

  const removeToast = (id: number) => {
    setToasts((prev) => prev.filter((toast) => toast.id !== id));
  };

  const selectedClip = clips.find((c) => c.id === selectedClipId) || clips[0];

  return (
    <div className="flex flex-col h-screen bg-neutral-950 text-white overflow-hidden">
      {/* Header */}
      <header className="h-16 border-b border-neutral-800 flex items-center px-6 bg-neutral-900 shadow-lg">
        <h1 className="text-2xl font-bold text-white">Video Clip Editor</h1>
        <div className="ml-auto text-sm text-neutral-400">
          {videoDuration > 0 ? (
            <span>
              Duration: {videoDuration.toFixed(1)}s
              {frameRate && ` | Frame Rate: ${frameRate.toFixed(0)} fps`}
            </span>
          ) : (
            <span className="flex items-center gap-2">
              <div className="w-4 h-4 border-2 border-blue-500 border-t-transparent rounded-full animate-spin" />
              Loading metadata...
            </span>
          )}
        </div>
      </header>

      {/* Main Content Area */}
      <div className="flex-1 flex overflow-hidden">
        {/* Left: Clip Edit Panel */}
        <div className="flex-1 overflow-auto">
          <ClipEditPanel
            clip={selectedClip}
            videoUrl={SAMPLE_DATA.input_url}
            videoDuration={videoDuration}
            frameRate={frameRate}
            onClipUpdate={handleClipUpdate}
            onShowToast={showToast}
          />
        </div>

        {/* Right: Composition Preview Panel */}
        <div className="flex-1 overflow-auto border-l border-neutral-800">
          <CompositionPreviewPanel
            clips={clips}
            videoUrl={SAMPLE_DATA.input_url}
            onShowToast={showToast}
            resetTrigger={compositionResetTrigger}
          />
        </div>
      </div>

      {/* Bottom: Clip View Panel */}
      <ClipViewPanel
        clips={clips}
        selectedClipId={selectedClipId}
        videoUrl={SAMPLE_DATA.input_url}
        onClipSelect={setSelectedClipId}
        onToggleComposition={handleToggleComposition}
      />

      {/* Hidden video element for metadata detection */}
      <video ref={metadataVideoRef} className="hidden" />

      {/* Toast Notifications */}
      <div className="fixed top-4 right-4 z-50 flex flex-col gap-2">
        {toasts.map((toast) => (
          <Toast
            key={toast.id}
            message={toast.message}
            type={toast.type}
            onClose={() => removeToast(toast.id)}
          />
        ))}
      </div>
    </div>
  );
};

export default App;
