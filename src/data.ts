import { VideoEditorInput } from './types';

export const SAMPLE_DATA: VideoEditorInput = {
  "input_url": "https://test-streams.mux.dev/x36xhzz/x36xhzz.m3u8",
  "clip_timestamps": [
    {
      "clip_heading": "Scene 1",
      "start_pts_timestamp": 208.830,
      "end_pts_timestamp": 227.61,
      "selectedForComposition": true
    },
    {
      "clip_heading": "Scene 2",
      "start_pts_timestamp": 297.10,
      "end_pts_timestamp": 331.776,
      "selectedForComposition": true
    }
  ]
};
