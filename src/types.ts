export interface ClipTimestamp {
  clip_heading: string;
  start_pts_timestamp: number;
  end_pts_timestamp: number;
  selectedForComposition: boolean;
}

export interface VideoEditorInput {
  input_url: string;
  clip_timestamps: ClipTimestamp[];
}

export interface ClipWithId extends ClipTimestamp {
  id: number; // 0 to N-1
}
