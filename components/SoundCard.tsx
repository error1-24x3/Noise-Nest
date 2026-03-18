
import React from 'react';
import { SavedSound } from '../types';
import { decodeBase64, pcmToWav, saveOrShareAudio } from '../services/audioUtils';

interface SoundCardProps {
  sound: SavedSound;
  onDelete: (id: string) => void;
  onPlay: (sound: SavedSound) => void;
}

export const SoundCard: React.FC<SoundCardProps> = ({ sound, onDelete, onPlay }) => {
  const handleDownload = (e: React.MouseEvent) => {
    e.stopPropagation();
    const bytes = decodeBase64(sound.audioData);
    const wavBlob = pcmToWav(bytes);
    
    const filename = `${sound.name.replace(/\s+/g, '_')}.wav`;

    const reader = new FileReader();
    reader.onloadend = async () => {
      const base64data = (reader.result as string).split(',')[1];
      try {
        await saveOrShareAudio(base64data, filename);
      } catch (err) {
        console.error("Download failed", err);
      }
    };
    reader.readAsDataURL(wavBlob);
  };

  return (
    <div 
      className="group relative bg-slate-900/40 border border-slate-800/60 p-4 rounded-3xl flex items-center gap-4 transition-all hover:bg-slate-800/80 cursor-pointer overflow-hidden"
      onClick={() => onPlay(sound)}
    >
      <div className="absolute left-0 top-0 bottom-0 w-1 bg-sky-500" />
      
      <button className="w-12 h-12 shrink-0 rounded-2xl flex items-center justify-center bg-sky-500/10 text-sky-400 group-hover:bg-sky-500 group-hover:text-white transition-all">
        <svg className="w-6 h-6 ml-0.5 fill-current" viewBox="0 0 20 20"><path d="M10 18a8 8 0 100-16 8 8 0 000 16zM9.555 7.168A1 1 0 008 8v4a1 1 0 001.555.832l3-2a1 1 0 000-1.664l-3-2z" /></svg>
      </button>

      <div className="flex-1 min-w-0">
        <h3 className="font-bold text-slate-100 truncate text-sm">{sound.name}</h3>
        <p className="text-[9px] text-slate-500 truncate uppercase font-black tracking-tighter opacity-60">
          {sound.description}
        </p>
      </div>

      <div className="flex items-center gap-2 pr-1">
        <button onClick={handleDownload} className="p-2 text-slate-500 hover:text-white transition-colors">
          <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-4l-4 4m0 0l-4-4m4 4V4" /></svg>
        </button>
        <button onClick={(e) => { e.stopPropagation(); onDelete(sound.id); }} className="p-2 text-slate-600 hover:text-red-400 transition-colors opacity-0 group-hover:opacity-100">
          <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" /></svg>
        </button>
      </div>
    </div>
  );
};
