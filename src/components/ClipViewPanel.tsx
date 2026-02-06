import React, { useRef, useEffect, useState } from 'react';
import Hls from 'hls.js';
import { ClipWithId } from '../types';
import { getFirstNWords } from '../utils';

interface ClipViewPanelProps {
  clips: ClipWithId[];
  selectedClipId: number;
  videoUrl: string;
  onClipSelect: (id: number) => void;
  onToggleComposition: (id: number) => void;
}

const ClipThumbnail: React.FC<{
  clip: ClipWithId;
  isSelected: boolean;
  videoUrl: string;
  onSelect: () => void;
  onToggleComposition: () => void;
}> = ({ clip, isSelected, videoUrl, onSelect, onToggleComposition }) => {
  const videoRef = useRef<HTMLVideoElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [thumbnail, setThumbnail] = useState<string | null>(null);
  const hlsRef = useRef<Hls | null>(null);
  const offsetDetectedRef = useRef(false);

  useEffect(() => {
    const video = videoRef.current;
    const canvas = canvasRef.current;
    if (!video || !canvas) return;

    const captureThumbnail = () => {
      const ctx = canvas.getContext('2d');
      if (ctx && video.readyState >= 2) {
        canvas.width = video.videoWidth;
        canvas.height = video.videoHeight;
        ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
        const thumbnailData = canvas.toDataURL('image/jpeg', 0.7);
        setThumbnail(thumbnailData);
      }
    };

    const seekToClipStart = (ptsOffset: number) => {
      // Convert absolute PTS to video time
      const videoTime = clip.start_pts_timestamp - ptsOffset;
      console.log(`Thumbnail: Seeking to clip start. PTS: ${clip.start_pts_timestamp}, Offset: ${ptsOffset}, Video time: ${videoTime}`);
      video.currentTime = videoTime;
    };

    if (Hls.isSupported()) {
      const hls = new Hls({
        enableWorker: true,
        maxBufferLength: 10,
      });
      hlsRef.current = hls;

      // Extract PTS offset using INIT_PTS_FOUND event (authoritative source)
      hls.on(Hls.Events.INIT_PTS_FOUND, (_event, data) => {
        const ptsRaw = data.initPTS;
        const timescale = data.timescale || 90000;

        if (ptsRaw !== undefined && ptsRaw !== null && !isNaN(ptsRaw)) {
          const ptsOffset = ptsRaw / timescale;
          console.log(`Thumbnail: PTS offset detected: ${ptsOffset} (${ptsRaw} / ${timescale})`);
          offsetDetectedRef.current = true;
          seekToClipStart(ptsOffset);
        }
      });

      // Fallback: Try to extract from level details
      hls.on(Hls.Events.LEVEL_LOADED, (_event, data) => {
        if (!offsetDetectedRef.current && data.details && data.details.fragments.length > 0) {
          const firstFragment = data.details.fragments[0];
          if (firstFragment.start !== undefined) {
            const ptsOffset = firstFragment.start;
            console.log(`Thumbnail: Using fallback PTS offset: ${ptsOffset}`);
            offsetDetectedRef.current = true;
            seekToClipStart(ptsOffset);
          }
        }
      });

      hls.loadSource(videoUrl);
      hls.attachMedia(video);

      video.addEventListener('seeked', captureThumbnail);
      video.addEventListener('loadeddata', captureThumbnail);
    } else if (video.canPlayType('application/vnd.apple.mpegurl')) {
      video.src = videoUrl;
      // For native HLS, seek to absolute PTS directly (browser handles offset)
      video.currentTime = clip.start_pts_timestamp;
      video.addEventListener('seeked', captureThumbnail);
      video.addEventListener('loadeddata', captureThumbnail);
    }

    return () => {
      if (hlsRef.current) {
        hlsRef.current.destroy();
        hlsRef.current = null;
      }
    };
  }, [videoUrl, clip.start_pts_timestamp]);

  const displayLabel = getFirstNWords(clip.clip_heading, 3);

  return (
    <div
      className={`relative flex-shrink-0 w-48 cursor-pointer transition-all duration-200 ${
        isSelected ? 'ring-4 ring-blue-500 scale-105' : 'hover:scale-102'
      }`}
      onClick={onSelect}
    >
      <div className="relative aspect-video bg-neutral-800 rounded-lg overflow-hidden">
        {thumbnail ? (
          <img src={thumbnail} alt={displayLabel} className="w-full h-full object-cover" />
        ) : (
          <div className="w-full h-full flex items-center justify-center">
            <div className="w-8 h-8 border-4 border-blue-500 border-t-transparent rounded-full animate-spin" />
          </div>
        )}
        <div className="absolute bottom-0 left-0 right-0 bg-gradient-to-t from-black/80 to-transparent p-2">
          <p className="text-white text-sm font-semibold truncate">{displayLabel}</p>
        </div>
      </div>
      <div className="absolute top-2 right-2 z-10">
        <input
          type="checkbox"
          checked={clip.selectedForComposition}
          onChange={(e) => {
            e.stopPropagation();
            onToggleComposition();
          }}
          className="w-5 h-5 cursor-pointer accent-blue-500"
        />
      </div>
      <video ref={videoRef} className="hidden" playsInline muted />
      <canvas ref={canvasRef} className="hidden" />
    </div>
  );
};

const ClipViewPanel: React.FC<ClipViewPanelProps> = ({
  clips,
  selectedClipId,
  videoUrl,
  onClipSelect,
  onToggleComposition,
}) => {
  return (
    <div className="bg-neutral-900 border-t border-neutral-800 p-4">
      <h3 className="text-xs font-bold text-neutral-400 uppercase mb-3">Clip View Panel</h3>
      <div className="flex gap-4 overflow-x-auto pb-2">
        {clips.map((clip) => (
          <ClipThumbnail
            key={clip.id}
            clip={clip}
            isSelected={selectedClipId === clip.id}
            videoUrl={videoUrl}
            onSelect={() => onClipSelect(clip.id)}
            onToggleComposition={() => onToggleComposition(clip.id)}
          />
        ))}
      </div>
    </div>
  );
};

export default ClipViewPanel;
