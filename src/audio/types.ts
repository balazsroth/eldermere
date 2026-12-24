/** Shape of public/assets/audio/manifest.json (written by tools/audio). Paths are relative to that folder. */
export type GroupId = 'core' | 'combat' | 'magic' | 'world' | 'monsters';

export interface SoundDef {
  /** Sprite group that holds the samples. */
  g: GroupId;
  /** Variations as [offsetSeconds, durationSeconds] in the group file. For loops: the seamless loop region. */
  v: [number, number][];
  /** Linear playback gain. */
  gain?: number;
  /** 0 (ambient detail) .. 10 (must be heard). */
  pri?: number;
  /** Random playback-rate spread, e.g. 0.06 = +-6 %. */
  pitch?: number;
  /** Simultaneous copies of this id. */
  max?: number;
  /** Distance in metres at which the sound is at full level; it falls off as 1/d beyond. */
  ref?: number;
  /** Reverb send multiplier (1 = normal). */
  rev?: number;
  /** 0..1: how much the music is pulled down while this plays. */
  duck?: number;
}

export interface FileDef {
  file: string;
  /** Seamless loop region inside the file, seconds. */
  loopStart?: number;
  loopEnd?: number;
  gain?: number;
}

export interface TrackDef extends FileDef {
  id: string;
  /** Length of the file in seconds. */
  duration: number;
}

export type MusicState = 'menu' | 'explore' | 'village' | 'forest' | 'combat' | 'boss' | 'crypt' | 'arena' | 'victory' | 'none';

export interface AudioManifest {
  version: number;
  groups: Partial<Record<GroupId, { file: string }>>;
  sounds: Record<string, SoundDef>;
  music: Partial<Record<Exclude<MusicState, 'none'>, TrackDef[]>>;
  beds: Record<string, FileDef>;
}
