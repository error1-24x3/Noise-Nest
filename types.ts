
export interface SavedSound {
  id: string;
  name: string;
  description: string;
  createdAt: number;
  audioData: string; // Base64 PCM
  params?: any; // Store synth parameters for recreation
}

export enum GenerationStatus {
  IDLE = 'IDLE',
  SUCCESS = 'SUCCESS',
  ERROR = 'ERROR'
}
