import React, { useRef, useEffect, useState, useCallback } from 'react';
import Hls from 'hls.js';
import { Play, Pause, ChevronLeft, ChevronRight, SkipBack, SkipForward } from 'lucide-react';
import { ClipWithId } from '../types';
import { formatTimestamp, formatTimestampHMS, getFirstNWords } from '../utils';
import Timeline from './Timeline';

interface ClipEditPanelProps {
  clip: ClipWithId;
  videoUrl: string;
  videoDuration: number;
  frameRate: number | null;
  onClipUpdate: (id: number, updates: Partial<ClipWithId>) => void;
  onShowToast: (message: string, type?: 'error' | 'success' | 'info') => void;
}

const ClipEditPanel: React.FC<ClipEditPanelProps> = ({
  clip,
  videoUrl,
  videoDuration,
  frameRate,
  onClipUpdate,
  onShowToast,
}) => {
  const videoRef = useRef<HTMLVideoElement>(null);
  const hlsRef = useRef<Hls | null>(null);
  const [isPlaying, setIsPlaying] = useState(false);
  const [isLoading, setIsLoading] = useState(true);
  const [currentTime, setCurrentTime] = useState(clip.start_pts_timestamp);
  const [showControls, setShowControls] = useState(true);
  const hideControlsTimeoutRef = useRef<NodeJS.Timeout | null>(null);

  // Web Audio API refs for sample-accurate audio control
  const audioCtxRef = useRef<AudioContext | null>(null);
  const gainNodeRef = useRef<GainNode | null>(null);
  const sourceNodeRef = useRef<MediaElementAudioSourceNode | null>(null);

  // Track actual audio playback timing
  const audioPlaybackStartTimeRef = useRef<number | null>(null);
  const audioPlaybackEndTimeRef = useRef<number | null>(null);
  const scheduledSamplesRef = useRef<number>(0);

  // PTS offset correction (video start time offset)
  const [videoStartOffset, setVideoStartOffset] = useState<number | null>(null);
  const offsetDetectedRef = useRef(false); // Track if offset has been detected to prevent overwriting

  // Draft state for uncommitted changes
  const [originalStart, setOriginalStart] = useState(clip.start_pts_timestamp);
  const [originalEnd, setOriginalEnd] = useState(clip.end_pts_timestamp);
  const [draftStart, setDraftStart] = useState(clip.start_pts_timestamp);
  const [draftEnd, setDraftEnd] = useState(clip.end_pts_timestamp);
  const [hasUncommittedChanges, setHasUncommittedChanges] = useState(false);

  const MIN_CLIP_DURATION = 2; // seconds

  // Helper function to convert absolute PTS to video time
  const ptsToVideoTime = useCallback((pts: number): number => {
    return videoStartOffset !== null ? pts - videoStartOffset : pts;
  }, [videoStartOffset]);

  // Helper function to convert video time to absolute PTS
  const videoTimeToPts = useCallback((videoTime: number): number => {
    return videoStartOffset !== null ? videoTime + videoStartOffset : videoTime;
  }, [videoStartOffset]);

  // Reset draft state when clip changes
  useEffect(() => {
    setOriginalStart(clip.start_pts_timestamp);
    setOriginalEnd(clip.end_pts_timestamp);
    setDraftStart(clip.start_pts_timestamp);
    setDraftEnd(clip.end_pts_timestamp);
    setHasUncommittedChanges(false);
  }, [clip.id]);

  // Initialize HLS and Web Audio API (only when videoUrl changes)
  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;

    setIsLoading(true);

    // Initialize Web Audio API for sample-accurate audio control
    if (!audioCtxRef.current) {
      try {
        const audioCtx = new (window.AudioContext || (window as any).webkitAudioContext)();
        audioCtxRef.current = audioCtx;

        // Create audio source and gain node
        const source = audioCtx.createMediaElementSource(video);
        const gainNode = audioCtx.createGain();

        // Connect: source -> gain -> destination
        source.connect(gainNode);
        gainNode.connect(audioCtx.destination);

        // Store references
        sourceNodeRef.current = source;
        gainNodeRef.current = gainNode;

        // Start with gain at 0 (muted), will be controlled during playback
        gainNode.gain.value = 0;

        console.log('Web Audio API initialized for clip playback');
      } catch (error) {
        console.error('Web Audio API initialization failed:', error);
      }
    }

    if (Hls.isSupported()) {
      if (hlsRef.current) {
        hlsRef.current.destroy();
      }

      const hls = new Hls({
        enableWorker: true,
        maxBufferLength: 30,
      });
      hlsRef.current = hls;

      // Register event handlers BEFORE loading source
      // Extract PTS offset using INIT_PTS_FOUND event (fires when initial PTS is discovered)
      // This is the AUTHORITATIVE source - always process it even if fallback already ran
      hls.on(Hls.Events.INIT_PTS_FOUND, (_event, data) => {
        const ptsRaw = data.initPTS;
        const timescale = data.timescale || 90000; // Default to 90000 for MPEG-TS

        console.log('HLS INIT_PTS_FOUND event. Raw PTS:', ptsRaw, 'Timescale:', timescale);
        console.log('Full data:', data);

        if (ptsRaw !== undefined && ptsRaw !== null && !isNaN(ptsRaw)) {
          // Convert from timescale units to seconds
          const ptsOffset = ptsRaw / timescale;
          console.log('Converted PTS offset (seconds):', ptsOffset, '=', ptsRaw, '/', timescale);
          console.log('This will OVERWRITE any fallback value');
          setVideoStartOffset(ptsOffset);
          offsetDetectedRef.current = true; // Mark as detected

          // Seek to the clip start using the detected offset
          const clipVideoTime = clip.start_pts_timestamp - ptsOffset;
          console.log('Seeking to clip start. PTS:', clip.start_pts_timestamp, 'Offset:', ptsOffset, 'Video time:', clipVideoTime);

          // Wait for video to be ready before seeking
          const seekToClip = () => {
            video.currentTime = clipVideoTime;
            setIsLoading(false);
          };

          if (video.readyState >= 1) {
            seekToClip();
          } else {
            video.addEventListener('loadedmetadata', seekToClip, { once: true });
          }
        }
      });

      // Fallback: Try to extract from level details if INIT_PTS_FOUND doesn't fire
      hls.on(Hls.Events.LEVEL_LOADED, (_event, data) => {
        console.log('HLS LEVEL_LOADED event. Offset already detected:', offsetDetectedRef.current);

        // Only use this as fallback if INIT_PTS_FOUND didn't work
        if (!offsetDetectedRef.current && data.details && data.details.fragments.length > 0) {
          const firstFragment = data.details.fragments[0];
          console.log('First fragment:', {
            start: firstFragment.start,
            startPTS: firstFragment.startPTS,
            startDTS: firstFragment.startDTS,
            duration: firstFragment.duration
          });

          if (firstFragment.start !== undefined) {
            const ptsOffset = firstFragment.start;
            console.log('Using fragment.start as fallback PTS offset:', ptsOffset);
            setVideoStartOffset(ptsOffset);
            offsetDetectedRef.current = true; // Mark as detected

            const clipVideoTime = clip.start_pts_timestamp - ptsOffset;
            console.log('Seeking to clip start (fallback). PTS:', clip.start_pts_timestamp, 'Offset:', ptsOffset, 'Video time:', clipVideoTime);

            const seekToClip = () => {
              video.currentTime = clipVideoTime;
              setIsLoading(false);
            };

            if (video.readyState >= 1) {
              seekToClip();
            } else {
              video.addEventListener('loadedmetadata', seekToClip, { once: true });
            }
          }
        }
      });

      hls.on(Hls.Events.MANIFEST_PARSED, () => {
        console.log('HLS manifest parsed. Video duration:', video.duration);
      });

      hls.on(Hls.Events.ERROR, (_event, data) => {
        console.error('HLS Error:', data);
        if (data.fatal) {
          console.error('Fatal HLS error. Type:', data.type, 'Details:', data.details);
          setIsLoading(false);
        }
      });

      video.addEventListener('loadeddata', () => {
        console.log('Video loadeddata event. readyState:', video.readyState);
        setIsLoading(false);
      });

      // Load source and attach media AFTER registering all event handlers
      hls.loadSource(videoUrl);
      hls.attachMedia(video);
    } else if (video.canPlayType('application/vnd.apple.mpegurl')) {
      video.src = videoUrl;

      const handleLoadedMetadata = () => {
        console.log('Native HLS loadedmetadata. Duration:', video.duration, 'readyState:', video.readyState);

        if (videoStartOffset === null) {
          // For native HLS, we can't easily extract PTS from fragments
          // Default to 0 (assumes video starts at PTS 0)
          console.warn('Native HLS: Cannot extract PTS offset. Defaulting to 0');
          console.warn('If your clips use absolute PTS values, you may need to manually configure the offset');
          setVideoStartOffset(0);
          video.currentTime = clip.start_pts_timestamp;
          setIsLoading(false);
        }
        video.removeEventListener('loadedmetadata', handleLoadedMetadata);
      };
      video.addEventListener('loadedmetadata', handleLoadedMetadata);
      video.addEventListener('loadeddata', () => {
        console.log('Video loadeddata event (native). readyState:', video.readyState);
      });
    }

    return () => {
      if (hlsRef.current) {
        hlsRef.current.destroy();
        hlsRef.current = null;
      }
    };
  }, [videoUrl]); // Only reinitialize when videoUrl changes

  // Seek to clip start when clip changes (after offset is detected)
  useEffect(() => {
    const video = videoRef.current;
    console.log('Clip changed effect. videoStartOffset:', videoStartOffset, 'clip.id:', clip.id, 'draftStart:', draftStart);

    if (!video) {
      console.log('No video element');
      return;
    }

    if (videoStartOffset === null) {
      console.log('Offset not detected yet, waiting...');
      return;
    }

    // Only seek if HLS is ready and not playing
    if (video.readyState >= 2 && !isPlaying) {
      const clipVideoTime = ptsToVideoTime(draftStart);
      console.log('Seeking to clip. Video time:', clipVideoTime, 'PTS:', draftStart, 'readyState:', video.readyState);
      video.currentTime = clipVideoTime;
    } else {
      console.log('Video not ready or playing. readyState:', video.readyState, 'isPlaying:', isPlaying);

      // If video is not ready, wait for it
      if (video.readyState < 2) {
        const handleCanPlay = () => {
          const clipVideoTime = ptsToVideoTime(draftStart);
          console.log('Video ready after waiting. Seeking to:', clipVideoTime);
          video.currentTime = clipVideoTime;
          video.removeEventListener('canplay', handleCanPlay);
        };
        video.addEventListener('canplay', handleCanPlay);
      }
    }
  }, [clip.id, draftStart, videoStartOffset, isPlaying, ptsToVideoTime]);

  // Monitor playback and loop within clip bounds
  useEffect(() => {
    const video = videoRef.current;
    if (!video || videoStartOffset === null) return;

    const handleTimeUpdate = () => {
      // Convert video time back to PTS for display
      const currentPts = videoTimeToPts(video.currentTime);
      setCurrentTime(currentPts);

      // Check if we've reached the end (compare in video time)
      const endVideoTime = ptsToVideoTime(draftEnd);
      if (video.currentTime >= endVideoTime) {
        // Seek back to exact end point to avoid playing past it
        // (timeupdate fires infrequently, so we may have overshot)
        video.currentTime = endVideoTime;
        video.pause();
        setIsPlaying(false);

        // Log actual samples played
        const audioCtx = audioCtxRef.current;
        if (audioCtx && audioPlaybackStartTimeRef.current !== null && audioPlaybackEndTimeRef.current !== null) {
          const actualEndTime = audioCtx.currentTime;
          const actualDuration = audioPlaybackEndTimeRef.current - audioPlaybackStartTimeRef.current;
          const actualSamplesPlayed = Math.floor(actualDuration * audioCtx.sampleRate);

          console.log(`━━━ CLIP PLAYBACK ENDED ━━━`);
          console.log(`Scheduled samples: ${scheduledSamplesRef.current.toLocaleString()} samples`);
          console.log(`ACTUAL samples played: ${actualSamplesPlayed.toLocaleString()} samples`);
          console.log(`Actual duration: ${actualDuration.toFixed(6)}s`);
          console.log(`AudioContext time at end: ${actualEndTime.toFixed(6)}`);
          console.log(`Difference: ${(actualSamplesPlayed - scheduledSamplesRef.current).toLocaleString()} samples`);
        }
      }
    };

    video.addEventListener('timeupdate', handleTimeUpdate);
    return () => video.removeEventListener('timeupdate', handleTimeUpdate);
  }, [draftStart, draftEnd, isPlaying, videoStartOffset, ptsToVideoTime, videoTimeToPts]);

  // Auto-hide controls when playing
  useEffect(() => {
    if (isPlaying) {
      // Hide controls after a short delay when playing starts
      const timeout = setTimeout(() => {
        setShowControls(false);
      }, 3000); // 3 seconds delay
      hideControlsTimeoutRef.current = timeout;
    } else {
      // Show controls when paused
      setShowControls(true);
      if (hideControlsTimeoutRef.current) {
        clearTimeout(hideControlsTimeoutRef.current);
        hideControlsTimeoutRef.current = null;
      }
    }

    return () => {
      if (hideControlsTimeoutRef.current) {
        clearTimeout(hideControlsTimeoutRef.current);
      }
    };
  }, [isPlaying]);

  // Handle mouse movement to show controls
  const handleMouseMove = useCallback(() => {
    setShowControls(true);

    // Clear existing timeout
    if (hideControlsTimeoutRef.current) {
      clearTimeout(hideControlsTimeoutRef.current);
    }

    // Only auto-hide if playing
    if (isPlaying) {
      hideControlsTimeoutRef.current = setTimeout(() => {
        setShowControls(false);
      }, 3000); // 3 seconds of inactivity
    }
  }, [isPlaying]);

  // Handle mouse leaving the player area
  const handleMouseLeave = useCallback(() => {
    // Clear any existing timeout
    if (hideControlsTimeoutRef.current) {
      clearTimeout(hideControlsTimeoutRef.current);
      hideControlsTimeoutRef.current = null;
    }

    // Hide controls immediately when mouse leaves (only if playing)
    if (isPlaying) {
      setShowControls(false);
    }
  }, [isPlaying]);

  const togglePlay = useCallback(() => {
    const video = videoRef.current;
    const audioCtx = audioCtxRef.current;
    const gainNode = gainNodeRef.current;
    if (!video || videoStartOffset === null || !audioCtx || !gainNode) return;

    if (isPlaying) {
      video.pause();
      // Mute audio immediately
      gainNode.gain.cancelScheduledValues(audioCtx.currentTime);
      gainNode.gain.setValueAtTime(0, audioCtx.currentTime);
      setIsPlaying(false);
    } else {
      // Resume audio context if needed (browser requirement)
      if (audioCtx.state === 'suspended') {
        audioCtx.resume();
      }

      // Ensure we're within clip bounds (convert PTS to video time)
      const startVideoTime = ptsToVideoTime(draftStart);
      const endVideoTime = ptsToVideoTime(draftEnd);
      if (video.currentTime < startVideoTime || video.currentTime >= endVideoTime) {
        video.currentTime = startVideoTime;
      }

      // Calculate exact audio timing using AudioContext time
      // Map video.currentTime to when it will actually play in AudioContext time
      const videoStartDelay = 0.02; // Small delay for video to start (20ms)
      const playStartTime = audioCtx.currentTime + videoStartDelay;

      // Calculate when audio should start and end based on current video position
      const currentVideoTime = video.currentTime;
      const timeIntoClip = Math.max(0, currentVideoTime - startVideoTime);
      const audioStartTime = playStartTime;
      const clipDuration = endVideoTime - startVideoTime;
      const remainingDuration = clipDuration - timeIntoClip;
      const audioEndTime = audioStartTime + remainingDuration;

      // Schedule sample-accurate gain changes
      gainNode.gain.cancelScheduledValues(audioCtx.currentTime);
      gainNode.gain.setValueAtTime(0, audioCtx.currentTime);
      gainNode.gain.setValueAtTime(1, audioStartTime);
      gainNode.gain.setValueAtTime(1, audioEndTime);
      gainNode.gain.setValueAtTime(0, audioEndTime);

      // Calculate exact number of samples
      const sampleRate = audioCtx.sampleRate;
      const totalClipDuration = draftEnd - draftStart; // Full clip duration in PTS seconds
      const totalSamples = Math.floor(totalClipDuration * sampleRate);
      const remainingSamples = Math.floor(remainingDuration * sampleRate);

      // Store timing for actual playback verification
      audioPlaybackStartTimeRef.current = audioStartTime;
      audioPlaybackEndTimeRef.current = audioEndTime;
      scheduledSamplesRef.current = remainingSamples;

      console.log(`━━━ CLIP PLAYBACK STARTED ━━━`);
      console.log(`Clip ID: ${clip.id}`);
      console.log(`PTS Range: ${draftStart.toFixed(6)} → ${draftEnd.toFixed(6)} (${totalClipDuration.toFixed(6)}s)`);
      console.log(`Sample Rate: ${sampleRate} Hz`);
      console.log(`Total Clip Samples: ${totalSamples.toLocaleString()} samples`);
      console.log(`SCHEDULED to play: ${remainingSamples.toLocaleString()} samples (${remainingDuration.toFixed(6)}s)`);
      console.log(`Audio scheduled: start=${audioStartTime.toFixed(6)}, end=${audioEndTime.toFixed(6)}`);

      video.play().catch(console.error);
      setIsPlaying(true);
    }
  }, [isPlaying, draftStart, draftEnd, videoStartOffset, ptsToVideoTime]);

  const seekToStart = useCallback(() => {
    const video = videoRef.current;
    if (!video || videoStartOffset === null) return;
    const startVideoTime = ptsToVideoTime(draftStart);
    video.currentTime = startVideoTime;
    setCurrentTime(draftStart);
  }, [draftStart, videoStartOffset, ptsToVideoTime]);

  const seekToEnd = useCallback(() => {
    const video = videoRef.current;
    if (!video || videoStartOffset === null) return;
    // Seek to just before the end to avoid loop-back (apply offset in PTS, then convert)
    const seekPts = Math.max(draftStart, draftEnd - 0.001);
    const seekVideoTime = ptsToVideoTime(seekPts);
    video.currentTime = seekVideoTime;
    setCurrentTime(seekPts);
  }, [draftStart, draftEnd, videoStartOffset, ptsToVideoTime]);

  const handleTimelineSeek = useCallback((timePts: number) => {
    const video = videoRef.current;
    if (!video || videoStartOffset === null) return;
    // Timeline passes PTS value, convert to video playback time for seeking
    const videoTime = ptsToVideoTime(timePts);
    video.currentTime = videoTime;
    setCurrentTime(timePts);
  }, [videoStartOffset, ptsToVideoTime]);

  const adjustTimestamp = useCallback((
    field: 'start_pts_timestamp' | 'end_pts_timestamp',
    delta: number,
    seekTo?: 'start' | 'end'
  ) => {
    const currentStart = draftStart;
    const currentEnd = draftEnd;

    let newStart = currentStart;
    let newEnd = currentEnd;

    if (field === 'start_pts_timestamp') {
      newStart = currentStart + delta;
      // Clamp to valid range
      newStart = Math.max(0, Math.min(newStart, videoDuration));
      // Ensure min duration
      if (newEnd - newStart < MIN_CLIP_DURATION) {
        onShowToast(`Minimum clip duration is ${MIN_CLIP_DURATION} seconds`, 'error');
        newStart = Math.max(0, newEnd - MIN_CLIP_DURATION);
      }
    } else {
      newEnd = currentEnd + delta;
      // Clamp to valid range
      newEnd = Math.max(0, Math.min(newEnd, videoDuration));
      // Ensure min duration
      if (newEnd - newStart < MIN_CLIP_DURATION) {
        onShowToast(`Minimum clip duration is ${MIN_CLIP_DURATION} seconds`, 'error');
        newEnd = Math.min(videoDuration, newStart + MIN_CLIP_DURATION);
      }
    }

    // Check if we hit boundaries
    if ((field === 'start_pts_timestamp' && newStart === 0 && delta < 0) ||
        (field === 'end_pts_timestamp' && newEnd === videoDuration && delta > 0)) {
      onShowToast('Cannot expand beyond source boundaries', 'error');
    }

    // Update draft state instead of committing immediately
    setDraftStart(newStart);
    setDraftEnd(newEnd);
    setHasUncommittedChanges(true);

    // Seek to new position (convert PTS to video time)
    if (videoRef.current && videoStartOffset !== null) {
      if (seekTo === 'start') {
        videoRef.current.currentTime = ptsToVideoTime(newStart);
      } else if (seekTo === 'end') {
        // Seek to just before the end to avoid triggering the loop-back in timeupdate handler
        // Use a small offset (1ms) to stay within bounds while showing the new end position
        const seekPts = Math.max(newStart, newEnd - 0.001);
        videoRef.current.currentTime = ptsToVideoTime(seekPts);
      } else {
        const seekPts = field === 'start_pts_timestamp' ? newStart : newEnd;
        videoRef.current.currentTime = ptsToVideoTime(seekPts);
      }
    }
  }, [draftStart, draftEnd, videoDuration, frameRate, onShowToast, videoStartOffset, ptsToVideoTime]);

  const handleCommit = useCallback(() => {
    if (!hasUncommittedChanges) return;

    // Apply changes to actual clip
    onClipUpdate(clip.id, {
      start_pts_timestamp: draftStart,
      end_pts_timestamp: draftEnd,
    });

    // Update original state to match committed state
    setOriginalStart(draftStart);
    setOriginalEnd(draftEnd);
    setHasUncommittedChanges(false);

    onShowToast('Changes committed successfully', 'success');
  }, [hasUncommittedChanges, draftStart, draftEnd, clip.id, onClipUpdate, onShowToast]);

  const handleUndo = useCallback(() => {
    if (!hasUncommittedChanges) return;

    // Revert to original state
    setDraftStart(originalStart);
    setDraftEnd(originalEnd);
    setHasUncommittedChanges(false);

    // Seek video back to original start (convert PTS to video time)
    if (videoRef.current && videoStartOffset !== null) {
      videoRef.current.currentTime = ptsToVideoTime(originalStart);
      setCurrentTime(originalStart);
    }

    onShowToast('Changes undone', 'info');
  }, [hasUncommittedChanges, originalStart, originalEnd, onShowToast, videoStartOffset, ptsToVideoTime]);

  const frameDelta = frameRate ? 1 / frameRate : 0;

  const displayLabel = getFirstNWords(clip.clip_heading, 3);
  const duration = draftEnd - draftStart;

  return (
    <div className="flex-1 bg-neutral-900 p-6 flex flex-col">
      <h3 className="text-xs font-bold text-neutral-400 uppercase mb-3">Selected Clip Edit Panel</h3>

      <div className="flex-1 flex flex-col items-center justify-center">
        <div className="w-full max-w-3xl">
          {/* Video Player */}
          <div
            className="relative aspect-video bg-black rounded-lg overflow-hidden shadow-2xl border border-neutral-800"
            onMouseMove={handleMouseMove}
            onMouseLeave={handleMouseLeave}
          >
            <video
              ref={videoRef}
              className="w-full h-full object-contain"
              playsInline
            />

            {isLoading && (
              <div className="absolute inset-0 flex items-center justify-center bg-black/50">
                <div className="w-12 h-12 border-4 border-blue-500 border-t-transparent rounded-full animate-spin" />
              </div>
            )}

            {/* Play/Pause Overlay */}
            <div
              className={`absolute inset-0 flex items-center justify-center gap-4 transition-opacity duration-300 ${
                showControls ? 'opacity-100' : 'opacity-0 pointer-events-none'
              }`}
            >
              <button
                onClick={seekToStart}
                className="w-12 h-12 rounded-full bg-white/90 hover:bg-white flex items-center justify-center transition-all hover:scale-110 shadow-lg"
                title="Seek to start of clip"
              >
                <SkipBack size={24} className="text-black" fill="currentColor" />
              </button>
              <button
                onClick={togglePlay}
                className="w-16 h-16 rounded-full bg-white/90 hover:bg-white flex items-center justify-center transition-all hover:scale-110 shadow-lg"
              >
                {isPlaying ? <Pause size={32} className="text-black" fill="currentColor" /> : <Play size={32} className="text-black ml-1" fill="currentColor" />}
              </button>
              <button
                onClick={seekToEnd}
                className="w-12 h-12 rounded-full bg-white/90 hover:bg-white flex items-center justify-center transition-all hover:scale-110 shadow-lg"
                title="Seek to end of clip"
              >
                <SkipForward size={24} className="text-black" fill="currentColor" />
              </button>
            </div>

            {/* Clip Info Overlay */}
            <div className="absolute top-4 left-4">
              <h4 className="text-lg font-bold text-white drop-shadow-md">{displayLabel}</h4>
              <p className="text-xs text-neutral-300 font-mono bg-black/50 px-2 py-1 rounded inline-block backdrop-blur-sm">
                {formatTimestamp(draftStart)} - {formatTimestamp(draftEnd)} ({formatTimestamp(duration)})
                {hasUncommittedChanges && (
                  <span className="ml-2 text-yellow-400">*</span>
                )}
              </p>
            </div>

            {/* PTS Timestamp Overlay (Bottom Left) */}
            <div className="absolute bottom-4 left-4">
              <p className="text-sm text-white font-mono bg-black/70 px-3 py-1.5 rounded backdrop-blur-sm">
                PTS: {formatTimestampHMS(currentTime)}
              </p>
            </div>
          </div>

          {/* Timeline */}
          <div className="mt-4">
            <Timeline
              clipStart={draftStart}
              clipEnd={draftEnd}
              videoDuration={videoStartOffset !== null ? videoDuration + videoStartOffset : videoDuration}
              currentTime={currentTime}
              onSeek={handleTimelineSeek}
            />
          </div>

          {/* Edit Controls */}
          <div className="mt-6 flex items-center justify-center gap-8">
            {/* Start Time Controls */}
            <div className="flex flex-col items-center gap-2">
              <span className="text-xs text-neutral-400 font-semibold">Start Time</span>
              <div className="flex gap-2">
                <button
                  onClick={() => adjustTimestamp('start_pts_timestamp', -5, 'end')}
                  className="px-3 py-2 bg-neutral-800 hover:bg-neutral-700 text-white rounded font-medium transition-colors"
                  title="Decrease start time by 5 seconds"
                >
                  -5
                </button>
                <button
                  onClick={() => adjustTimestamp('start_pts_timestamp', -1, 'end')}
                  className="px-3 py-2 bg-neutral-800 hover:bg-neutral-700 text-white rounded font-medium transition-colors"
                  title="Decrease start time by 1 second"
                >
                  -1
                </button>
                <button
                  onClick={() => adjustTimestamp('start_pts_timestamp', 1, 'end')}
                  className="px-3 py-2 bg-neutral-800 hover:bg-neutral-700 text-white rounded font-medium transition-colors"
                  title="Increase start time by 1 second"
                >
                  +1
                </button>
                <button
                  onClick={() => adjustTimestamp('start_pts_timestamp', 5, 'end')}
                  className="px-3 py-2 bg-neutral-800 hover:bg-neutral-700 text-white rounded font-medium transition-colors"
                  title="Increase start time by 5 seconds"
                >
                  +5
                </button>
                <button
                  onClick={() => adjustTimestamp('start_pts_timestamp', -frameDelta, 'end')}
                  disabled={!frameRate}
                  className="px-3 py-2 bg-neutral-800 hover:bg-neutral-700 text-white rounded disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
                  title={frameRate ? 'Decrease start time by a frame' : 'Frame rate not detected'}
                >
                  <ChevronLeft size={18} />
                </button>
                <button
                  onClick={() => adjustTimestamp('start_pts_timestamp', frameDelta, 'end')}
                  disabled={!frameRate}
                  className="px-3 py-2 bg-neutral-800 hover:bg-neutral-700 text-white rounded disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
                  title={frameRate ? 'Increase start time by a frame' : 'Frame rate not detected'}
                >
                  <ChevronRight size={18} />
                </button>
              </div>
            </div>

            {/* End Time Controls */}
            <div className="flex flex-col items-center gap-2">
              <span className="text-xs text-neutral-400 font-semibold">End Time</span>
              <div className="flex gap-2">
                <button
                  onClick={() => adjustTimestamp('end_pts_timestamp', -5, 'end')}
                  className="px-3 py-2 bg-neutral-800 hover:bg-neutral-700 text-white rounded font-medium transition-colors"
                  title="Decrease end time by 5 seconds"
                >
                  -5
                </button>
                <button
                  onClick={() => adjustTimestamp('end_pts_timestamp', -1, 'end')}
                  className="px-3 py-2 bg-neutral-800 hover:bg-neutral-700 text-white rounded font-medium transition-colors"
                  title="Decrease end time by 1 second"
                >
                  -1
                </button>
                <button
                  onClick={() => adjustTimestamp('end_pts_timestamp', 1, 'end')}
                  className="px-3 py-2 bg-neutral-800 hover:bg-neutral-700 text-white rounded font-medium transition-colors"
                  title="Increase end time by 1 second"
                >
                  +1
                </button>
                <button
                  onClick={() => adjustTimestamp('end_pts_timestamp', 5, 'end')}
                  className="px-3 py-2 bg-neutral-800 hover:bg-neutral-700 text-white rounded font-medium transition-colors"
                  title="Increase end time by 5 seconds"
                >
                  +5
                </button>
                <button
                  onClick={() => adjustTimestamp('end_pts_timestamp', -frameDelta, 'end')}
                  disabled={!frameRate}
                  className="px-3 py-2 bg-neutral-800 hover:bg-neutral-700 text-white rounded disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
                  title={frameRate ? 'Decrease end time by a frame' : 'Frame rate not detected'}
                >
                  <ChevronLeft size={18} />
                </button>
                <button
                  onClick={() => adjustTimestamp('end_pts_timestamp', frameDelta, 'end')}
                  disabled={!frameRate}
                  className="px-3 py-2 bg-neutral-800 hover:bg-neutral-700 text-white rounded disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
                  title={frameRate ? 'Increase end time by a frame' : 'Frame rate not detected'}
                >
                  <ChevronRight size={18} />
                </button>
              </div>
            </div>
          </div>

          {/* Commit/Undo Controls */}
          {hasUncommittedChanges && (
            <div className="mt-6 flex items-center justify-center gap-4">
              <button
                onClick={handleUndo}
                className="px-6 py-2 bg-neutral-800 hover:bg-neutral-700 text-white rounded font-medium transition-colors flex items-center gap-2"
              >
                <span>Undo Changes</span>
              </button>
              <button
                onClick={handleCommit}
                className="px-6 py-2 bg-blue-600 hover:bg-blue-500 text-white rounded font-medium transition-colors flex items-center gap-2"
              >
                <span>Commit Changes</span>
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

export default ClipEditPanel;
