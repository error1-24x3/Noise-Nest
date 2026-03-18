import { Filesystem, Directory, Encoding } from '@capacitor/filesystem';
import { Share } from '@capacitor/share';
import { Toast } from '@capacitor/toast';
import { Capacitor } from '@capacitor/core';

export const DEFAULT_SAMPLE_RATE = 44100;

export async function saveOrShareAudio(base64Data: string, filename: string): Promise<string> {
  // Check if native (Android/iOS)
  if (Capacitor.isNativePlatform()) {
    try {
      // 1. Check/Request permissions for storage
      const permStatus = await Filesystem.checkPermissions();
      if (permStatus.publicStorage !== 'granted') {
        await Filesystem.requestPermissions();
      }

      // 2. Write the file to the Documents directory
      const savedFile = await Filesystem.writeFile({
        path: filename,
        data: base64Data,
        directory: Directory.Documents,
        recursive: true
      });

      // 3. Inform the user
      await Toast.show({
        text: `Saved to Documents/${filename}`,
        duration: 'long'
      });

      // Optionally still allow sharing if the user wants, 
      // but the primary request was "Download" (Save).
      // If we want to offer both, we could show an ActionSheet, 
      // but for now, let's fulfill the "Download" requirement directly.

      return `Saved to ${savedFile.uri}`;
    } catch (e: any) {
      console.error("Native save failed", e);
      // Fallback to share if saving to Documents fails (e.g. permission denied)
      try {
        const savedFile = await Filesystem.writeFile({
          path: filename,
          data: base64Data,
          directory: Directory.Cache,
        });
        await Share.share({
          title: 'Download Sound',
          url: savedFile.uri,
        });
        return "Opened share (save failed)";
      } catch (e2) {
        throw new Error("Failed to save file: " + e.message);
      }
    }
  } else {
    // Web fallback
    const bytes = decodeBase64(base64Data);
    const wavBlob = pcmToWav(bytes);
    const url = URL.createObjectURL(wavBlob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    return "Download started";
  }
}

export function decodeBase64(base64: string): Uint8Array {
  const binaryString = atob(base64.replace(/[^A-Za-z0-9+/=]/g, ''));
  const len = binaryString.length;
  const bytes = new Uint8Array(len);
  for (let i = 0; i < len; i++) {
    bytes[i] = binaryString.charCodeAt(i);
  }
  return bytes;
}

export function encodeBase64(bytes: Uint8Array): string {
  let binary = '';
  const len = bytes.byteLength;
  for (let i = 0; i < len; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary);
}

export async function decodeAudioData(
  data: Uint8Array,
  ctx: AudioContext,
  sampleRate: number = DEFAULT_SAMPLE_RATE
): Promise<AudioBuffer> {
  const dataInt16 = new Int16Array(data.buffer, data.byteOffset, data.byteLength / 2);
  const buffer = ctx.createBuffer(1, dataInt16.length, sampleRate);
  const channelData = buffer.getChannelData(0);
  for (let i = 0; i < dataInt16.length; i++) {
    channelData[i] = dataInt16[i] / 32768.0;
  }
  return buffer;
}

export function pcmToWav(pcmData: Uint8Array, sampleRate: number = DEFAULT_SAMPLE_RATE): Blob {
  const header = new ArrayBuffer(44);
  const view = new DataView(header);
  const writeString = (offset: number, string: string) => {
    for (let i = 0; i < string.length; i++) {
      view.setUint8(offset + i, string.charCodeAt(i));
    }
  };
  writeString(0, 'RIFF');
  view.setUint32(4, 36 + pcmData.length, true);
  writeString(8, 'WAVE');
  writeString(12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true); 
  view.setUint16(22, 1, true); 
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  writeString(36, 'data');
  view.setUint32(40, pcmData.length, true);
  return new Blob([header, pcmData], { type: 'audio/wav' });
}

export type EngineType = 
  | 'metal' | 'wood' | 'glass' | 'explosion' | 'splash'
  | 'door' | 'footstep' | 'paper' | 'clock' | 'fire'
  | 'wind' | 'rain' | 'waves' | 'thunder' | 'bird'
  | 'click' | 'blip' | 'swoosh' | 'spark' | 'computer'
  | 'laser' | 'powerup' | 'hum' | 'buzz' | 'teleport'
  | 'drone' | 'void' | 'starship' | 'static' | 'sub'
  | 'kick' | 'snare' | 'hihat' | 'clap' | 'heartbeat'
  | 'engine' | 'gear' | 'hydraulic' | 'lever' | 'ratchet'
  | 'success' | 'error' | 'alert' | 'glitch' | 'notification'
  | 'growl' | 'bubbling' | 'swarm' | 'whistle' | 'chirp'
  | 'sampler';

export interface SynthParams {
  type: EngineType;
  frequency: number;
  decay: number;
  resonance: number;
  noiseMix: number;
  variation: number;
  pitchVariation: number;
}

export async function runSynthesis(
  params: SynthParams, 
  sampleRate: number = DEFAULT_SAMPLE_RATE,
  baseBuffer?: AudioBuffer
): Promise<string> {
  const duration = (params.type === 'sampler' && baseBuffer) 
    ? baseBuffer.duration 
    : Math.max(0.05, params.decay * 3.5);

  const offlineCtx = new (window.OfflineAudioContext || (window as any).webkitOfflineAudioContext)(1, Math.ceil(sampleRate * duration), sampleRate);
  
  const osc = offlineCtx.createOscillator();
  const noiseGain = offlineCtx.createGain();
  const filter = offlineCtx.createBiquadFilter();
  const masterGain = offlineCtx.createGain();
  const sampleSource = offlineCtx.createBufferSource();

  const bufferSize = Math.ceil(sampleRate * duration);
  const noiseBuffer = offlineCtx.createBuffer(1, bufferSize, sampleRate);
  const noiseData = noiseBuffer.getChannelData(0);
  for (let i = 0; i < bufferSize; i++) {
    noiseData[i] = Math.random() * 2 - 1;
  }
  const noiseSource = offlineCtx.createBufferSource();
  noiseSource.buffer = noiseBuffer;

  if (params.type === 'sampler' && baseBuffer) {
    sampleSource.buffer = baseBuffer;
    sampleSource.connect(filter);
    sampleSource.playbackRate.setValueAtTime(params.frequency / 440, 0);
  } else {
    osc.connect(filter);
  }

  if (params.pitchVariation > 0) {
    const jitterLfo = offlineCtx.createOscillator();
    const jitterGain = offlineCtx.createGain();
    jitterLfo.frequency.setValueAtTime(10 + params.pitchVariation * 100, 0); 
    jitterGain.gain.setValueAtTime(params.frequency * params.pitchVariation * 0.5, 0);
    jitterLfo.connect(jitterGain);
    if (params.type === 'sampler' && baseBuffer) {
      const rGain = offlineCtx.createGain();
      rGain.gain.setValueAtTime(params.pitchVariation * 0.1, 0);
      jitterLfo.connect(rGain);
      rGain.connect(sampleSource.playbackRate);
    } else {
      jitterGain.connect(osc.frequency);
    }
    jitterLfo.start(0);
  }

  noiseSource.connect(noiseGain);
  noiseGain.connect(filter);
  filter.connect(masterGain);
  masterGain.connect(offlineCtx.destination);

  const now = offlineCtx.currentTime;
  masterGain.gain.setValueAtTime(0, now);
  masterGain.gain.linearRampToValueAtTime(0.8, now + 0.01);

  switch (params.type) {
    case 'metal': osc.type = 'sawtooth'; osc.frequency.setValueAtTime(params.frequency, now); filter.type = 'bandpass'; filter.frequency.setValueAtTime(params.frequency * 2, now); filter.Q.setValueAtTime(params.resonance * 30, now); noiseGain.gain.setValueAtTime(params.noiseMix, now); break;
    case 'wood': osc.type = 'sine'; osc.frequency.setValueAtTime(params.frequency / 2, now); filter.type = 'lowpass'; filter.frequency.setValueAtTime(params.frequency, now); noiseGain.gain.setValueAtTime(params.noiseMix * 0.2, now); break;
    case 'glass': osc.type = 'sine'; osc.frequency.setValueAtTime(params.frequency * 2, now); filter.type = 'highpass'; filter.frequency.setValueAtTime(params.frequency, now); filter.Q.setValueAtTime(20, now); noiseGain.gain.setValueAtTime(0.3 + params.noiseMix, now); break;
    case 'explosion': osc.frequency.setValueAtTime(60, now); osc.frequency.exponentialRampToValueAtTime(20, now + duration); noiseGain.gain.setValueAtTime(0.8, now); filter.type = 'lowpass'; filter.frequency.setValueAtTime(params.frequency, now); break;
    case 'splash': noiseGain.gain.setValueAtTime(0.7, now); filter.type = 'highpass'; filter.frequency.setValueAtTime(params.frequency * 2, now); filter.frequency.exponentialRampToValueAtTime(params.frequency, now + duration); break;
    case 'door': osc.type = 'sawtooth'; osc.frequency.setValueAtTime(params.frequency / 4, now); const dL = offlineCtx.createOscillator(); const dG = offlineCtx.createGain(); dL.frequency.setValueAtTime(10 + params.variation * 30, now); dG.gain.setValueAtTime(100, now); dL.connect(dG); dG.connect(osc.frequency); dL.start(now); filter.type = 'lowpass'; filter.frequency.setValueAtTime(params.frequency, now); break;
    case 'footstep': osc.frequency.setValueAtTime(80, now); osc.frequency.exponentialRampToValueAtTime(40, now + 0.1); noiseGain.gain.setValueAtTime(params.noiseMix * 0.5, now); filter.type = 'lowpass'; filter.frequency.setValueAtTime(params.frequency, now); break;
    case 'paper': noiseGain.gain.setValueAtTime(0.6, now); filter.type = 'highpass'; filter.frequency.setValueAtTime(params.frequency * 4, now); break;
    case 'clock': osc.type = 'square'; osc.frequency.setValueAtTime(params.frequency * 2, now); masterGain.gain.exponentialRampToValueAtTime(0.001, now + 0.05); break;
    case 'fire': noiseGain.gain.setValueAtTime(0.4, now); filter.type = 'bandpass'; filter.frequency.setValueAtTime(params.frequency, now); const fL = offlineCtx.createOscillator(); fL.frequency.setValueAtTime(25, now); const fG = offlineCtx.createGain(); fG.gain.setValueAtTime(0.3, now); fL.connect(fG); fG.connect(masterGain.gain); fL.start(now); break;
    case 'wind': noiseGain.gain.setValueAtTime(0.6, now); filter.type = 'lowpass'; filter.frequency.setValueAtTime(params.frequency, now); filter.Q.setValueAtTime(params.resonance * 10, now); break;
    case 'rain': noiseGain.gain.setValueAtTime(0.8, now); filter.type = 'highpass'; filter.frequency.setValueAtTime(params.frequency * 3, now); break;
    case 'waves': noiseGain.gain.setValueAtTime(0, now); noiseGain.gain.linearRampToValueAtTime(0.5, now + duration/2); noiseGain.gain.linearRampToValueAtTime(0, now + duration); filter.type = 'lowpass'; filter.frequency.setValueAtTime(params.frequency, now); break;
    case 'thunder': noiseGain.gain.setValueAtTime(0.9, now); filter.type = 'lowpass'; filter.frequency.setValueAtTime(params.frequency / 2, now); break;
    case 'bird': osc.type = 'sine'; osc.frequency.setValueAtTime(params.frequency * 2, now); osc.frequency.exponentialRampToValueAtTime(params.frequency * 4, now + 0.1); break;
    case 'click': osc.type = 'sine'; osc.frequency.setValueAtTime(params.frequency * 3, now); masterGain.gain.exponentialRampToValueAtTime(0.001, now + 0.02); break;
    case 'blip': osc.type = 'sine'; osc.frequency.setValueAtTime(params.frequency, now); osc.frequency.exponentialRampToValueAtTime(params.frequency * 1.5, now + 0.1); break;
    case 'swoosh': noiseGain.gain.setValueAtTime(0.5, now); filter.type = 'bandpass'; filter.frequency.setValueAtTime(100, now); filter.frequency.exponentialRampToValueAtTime(params.frequency * 4, now + duration/2); filter.frequency.exponentialRampToValueAtTime(100, now + duration); break;
    case 'spark': osc.type = 'square'; osc.frequency.setValueAtTime(params.frequency * 4, now); noiseGain.gain.setValueAtTime(0.7, now); break;
    case 'computer': osc.type = 'square'; osc.frequency.setValueAtTime(params.frequency, now); const cL = offlineCtx.createOscillator(); cL.frequency.setValueAtTime(15, now); const cG = offlineCtx.createGain(); cG.gain.setValueAtTime(1000, now); cL.connect(cG); cG.connect(osc.frequency); cL.start(now); break;
    case 'laser': osc.type = 'sine'; osc.frequency.setValueAtTime(params.frequency * 4, now); osc.frequency.exponentialRampToValueAtTime(50, now + 0.2); break;
    case 'powerup': osc.type = 'sawtooth'; osc.frequency.setValueAtTime(50, now); osc.frequency.linearRampToValueAtTime(params.frequency, now + duration); break;
    case 'hum': osc.type = 'sine'; osc.frequency.setValueAtTime(params.frequency / 4, now); filter.type = 'lowpass'; filter.frequency.setValueAtTime(params.frequency / 2, now); break;
    case 'buzz': osc.type = 'square'; osc.frequency.setValueAtTime(params.frequency, now); filter.type = 'lowpass'; filter.frequency.setValueAtTime(params.frequency * 2, now); break;
    case 'teleport': osc.type = 'sawtooth'; osc.frequency.setValueAtTime(params.frequency, now); filter.type = 'bandpass'; const tL = offlineCtx.createOscillator(); tL.frequency.setValueAtTime(20, now); tL.connect(filter.frequency); tL.start(now); break;
    case 'drone': osc.type = 'sawtooth'; osc.frequency.setValueAtTime(params.frequency / 8, now); filter.type = 'lowpass'; filter.frequency.setValueAtTime(params.frequency, now); filter.Q.setValueAtTime(params.resonance * 20, now); const drL = offlineCtx.createOscillator(); drL.frequency.setValueAtTime(0.5, now); const drG = offlineCtx.createGain(); drG.gain.setValueAtTime(0.2, now); drL.connect(drG); drG.connect(masterGain.gain); drL.start(now); break;
    case 'void': noiseGain.gain.setValueAtTime(0.5, now); filter.type = 'lowpass'; filter.frequency.setValueAtTime(20 + params.frequency / 10, now); filter.Q.setValueAtTime(params.resonance * 10, now); break;
    case 'starship': osc.type = 'square'; osc.frequency.setValueAtTime(params.frequency / 4, now); filter.type = 'bandpass'; filter.frequency.setValueAtTime(params.frequency, now); const sL = offlineCtx.createOscillator(); sL.frequency.setValueAtTime(0.1, now); sL.connect(filter.frequency); sL.start(now); break;
    case 'static': noiseGain.gain.setValueAtTime(params.noiseMix + 0.4, now); filter.type = 'highpass'; filter.frequency.setValueAtTime(params.frequency, now); break;
    case 'sub': osc.type = 'sine'; osc.frequency.setValueAtTime(40 + params.frequency / 20, now); filter.type = 'lowpass'; filter.frequency.setValueAtTime(100, now); break;
    case 'kick': osc.type = 'sine'; osc.frequency.setValueAtTime(params.frequency / 2, now); osc.frequency.exponentialRampToValueAtTime(20, now + 0.2); masterGain.gain.exponentialRampToValueAtTime(0.001, now + 0.4); break;
    case 'snare': noiseGain.gain.setValueAtTime(0.8, now); filter.type = 'highpass'; filter.frequency.setValueAtTime(params.frequency * 2, now); masterGain.gain.exponentialRampToValueAtTime(0.001, now + 0.2); break;
    case 'hihat': noiseGain.gain.setValueAtTime(0.9, now); filter.type = 'highpass'; filter.frequency.setValueAtTime(params.frequency * 8, now); masterGain.gain.exponentialRampToValueAtTime(0.001, now + 0.05); break;
    case 'clap': noiseGain.gain.setValueAtTime(0.8, now); filter.type = 'bandpass'; filter.frequency.setValueAtTime(params.frequency * 3, now); masterGain.gain.exponentialRampToValueAtTime(0.001, now + 0.1); break;
    case 'heartbeat': osc.type = 'sine'; osc.frequency.setValueAtTime(40, now); masterGain.gain.setValueAtTime(0, now); masterGain.gain.linearRampToValueAtTime(0.8, now + 0.01); masterGain.gain.exponentialRampToValueAtTime(0.001, now + 0.2); masterGain.gain.setValueAtTime(0, now + 0.3); masterGain.gain.linearRampToValueAtTime(0.6, now + 0.31); masterGain.gain.exponentialRampToValueAtTime(0.001, now + 0.5); break;
    case 'engine': osc.type = 'sawtooth'; osc.frequency.setValueAtTime(params.frequency / 10, now); filter.type = 'lowpass'; filter.frequency.setValueAtTime(params.frequency, now); break;
    case 'gear': osc.type = 'square'; osc.frequency.setValueAtTime(params.frequency * 4, now); const gL = offlineCtx.createOscillator(); gL.type = 'square'; gL.frequency.setValueAtTime(params.variation * 20, now); const gG = offlineCtx.createGain(); gG.gain.setValueAtTime(1, now); gL.connect(gG); gG.connect(masterGain.gain); gL.start(now); break;
    case 'hydraulic': noiseGain.gain.setValueAtTime(0.5, now); filter.type = 'lowpass'; filter.frequency.setValueAtTime(params.frequency, now); filter.frequency.linearRampToValueAtTime(20, now + duration); break;
    case 'lever': osc.type = 'triangle'; osc.frequency.setValueAtTime(params.frequency / 2, now); filter.type = 'lowpass'; break;
    case 'ratchet': osc.type = 'sawtooth'; osc.frequency.setValueAtTime(params.frequency * 5, now); const rL = offlineCtx.createOscillator(); rL.frequency.setValueAtTime(10 + params.variation * 50, now); const rG = offlineCtx.createGain(); rG.gain.setValueAtTime(1, now); rL.connect(rG); rG.connect(masterGain.gain); rL.start(now); break;
    case 'success': osc.type = 'sine'; osc.frequency.setValueAtTime(params.frequency, now); osc.frequency.setValueAtTime(params.frequency * 1.2, now + 0.1); osc.frequency.setValueAtTime(params.frequency * 1.5, now + 0.2); break;
    case 'error': osc.type = 'square'; osc.frequency.setValueAtTime(150, now); osc.frequency.setValueAtTime(100, now + 0.15); break;
    case 'alert': osc.type = 'square'; osc.frequency.setValueAtTime(params.frequency, now); const aL = offlineCtx.createOscillator(); aL.frequency.setValueAtTime(5, now); const aG = offlineCtx.createGain(); aG.gain.setValueAtTime(params.frequency / 2, now); aL.connect(aG); aG.connect(osc.frequency); aL.start(now); break;
    case 'glitch': osc.type = 'square'; osc.frequency.setValueAtTime(params.frequency, now); const glL = offlineCtx.createOscillator(); glL.frequency.setValueAtTime(30, now); glL.connect(osc.frequency); glL.start(now); noiseGain.gain.setValueAtTime(0.5, now); break;
    case 'notification': osc.type = 'sine'; osc.frequency.setValueAtTime(params.frequency * 2, now); osc.frequency.exponentialRampToValueAtTime(params.frequency, now + 0.3); break;
    case 'growl': osc.type = 'sawtooth'; osc.frequency.setValueAtTime(params.frequency / 8, now); filter.type = 'lowpass'; filter.Q.setValueAtTime(params.resonance * 20, now); const grL = offlineCtx.createOscillator(); grL.frequency.setValueAtTime(5 + params.variation * 20, now); grL.connect(filter.frequency); grL.start(now); break;
    case 'bubbling': osc.type = 'sine'; osc.frequency.setValueAtTime(params.frequency, now); const bL = offlineCtx.createOscillator(); bL.frequency.setValueAtTime(20, now); bL.connect(osc.frequency); bL.start(now); break;
    case 'swarm': osc.type = 'sawtooth'; osc.frequency.setValueAtTime(params.frequency * 2, now); const swL = offlineCtx.createOscillator(); swL.frequency.setValueAtTime(40, now); swL.connect(osc.frequency); swL.start(now); break;
    case 'whistle': osc.type = 'sine'; osc.frequency.setValueAtTime(params.frequency * 3, now); const wL = offlineCtx.createOscillator(); wL.frequency.setValueAtTime(5, now); const wG = offlineCtx.createGain(); wG.gain.setValueAtTime(50, now); wL.connect(wG); wG.connect(osc.frequency); wL.start(now); break;
    case 'chirp': osc.type = 'sine'; osc.frequency.setValueAtTime(params.frequency * 2, now); osc.frequency.linearRampToValueAtTime(params.frequency * 5, now + 0.1); break;
    case 'sampler': noiseGain.gain.setValueAtTime(params.noiseMix, now); filter.type = 'lowpass'; filter.frequency.setValueAtTime(Math.max(20, 20000 * (1 - params.variation)), now); filter.Q.setValueAtTime(params.resonance * 20, now); break;
  }

  masterGain.gain.exponentialRampToValueAtTime(0.001, now + duration);
  osc.start(now);
  noiseSource.start(now);
  if (params.type === 'sampler' && baseBuffer) sampleSource.start(now);

  const renderedBuffer = await offlineCtx.startRendering();
  const rawData = renderedBuffer.getChannelData(0);
  const int16Data = new Int16Array(rawData.length);
  for (let i = 0; i < rawData.length; i++) {
    let s = rawData[i];
    if (s > 1) s = 1; else if (s < -1) s = -1;
    int16Data[i] = s * 32767;
  }
  return encodeBase64(new Uint8Array(int16Data.buffer));
}
