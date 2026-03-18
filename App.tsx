import React, { useState, useEffect, useRef } from 'react';
import { GenerationStatus, SavedSound } from './types';
import { StorageService } from './services/storageService';
import { decodeBase64, decodeAudioData, runSynthesis, pcmToWav, SynthParams, EngineType, DEFAULT_SAMPLE_RATE, saveOrShareAudio, encodeBase64 } from './services/audioUtils';
import { SoundCard } from './components/SoundCard';

const ENGINE_CATEGORIES = {
  'IMPACTS': ['metal', 'wood', 'glass', 'explosion', 'splash'] as EngineType[],
  'FOLEY': ['door', 'footstep', 'paper', 'clock', 'fire'] as EngineType[],
  'NATURE': ['wind', 'rain', 'waves', 'thunder', 'bird'] as EngineType[],
  'SIGNAL': ['click', 'blip', 'swoosh', 'spark', 'computer'] as EngineType[],
  'SCI-FI': ['laser', 'powerup', 'hum', 'buzz', 'teleport'] as EngineType[],
  'ATMOS': ['drone', 'void', 'starship', 'static', 'sub'] as EngineType[],
  'RHYTHM': ['kick', 'snare', 'hihat', 'clap', 'heartbeat'] as EngineType[],
  'MACHINES': ['engine', 'gear', 'hydraulic', 'lever', 'ratchet'] as EngineType[],
  'SYSTEM': ['success', 'error', 'alert', 'glitch', 'notification'] as EngineType[],
  'ORGANIC': ['growl', 'bubbling', 'swarm', 'whistle', 'chirp'] as EngineType[]
};

const App: React.FC = () => {
  const [params, setParams] = useState<SynthParams>({
    type: 'footstep',
    frequency: 320,
    decay: 0.3,
    resonance: 0.2,
    noiseMix: 0.1,
    variation: 0.4,
    pitchVariation: 0.05
  });

  const [customName, setCustomName] = useState('');
  const [library, setLibrary] = useState<SavedSound[]>([]);
  const [currentPreview, setCurrentPreview] = useState<string | null>(null);
  const [isAudioActive, setIsAudioActive] = useState(false);
  const [importedBuffer, setImportedBuffer] = useState<AudioBuffer | null>(null);
  const [importFileName, setImportFileName] = useState<string>('');
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [useLooper, setUseLooper] = useState(false);
  
  const audioCtxRef = useRef<AudioContext | null>(null);
  const sourceNodeRef = useRef<AudioBufferSourceNode | null>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const analyzerRef = useRef<AnalyserNode | null>(null);
  const animationFrameRef = useRef<number>(0);
  const fileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    loadLibrary();
    return () => cancelAnimationFrame(animationFrameRef.current);
  }, []);

  const showStatus = (msg: string) => {
    setStatusMsg(msg);
    setTimeout(() => setStatusMsg(null), 3000);
  };

  const loadLibrary = async () => {
    try {
      const sounds = await StorageService.getAllSounds();
      setLibrary(sounds.sort((a, b) => b.createdAt - a.createdAt));
    } catch (err) {
      console.error("Library load failed", err);
    }
  };

  const startVisualizer = (analyzer: AnalyserNode) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const bufferLength = analyzer.frequencyBinCount;
    const dataArray = new Uint8Array(bufferLength);
    const draw = () => {
      animationFrameRef.current = requestAnimationFrame(draw);
      analyzer.getByteFrequencyData(dataArray);
      ctx.fillStyle = '#0f172a';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      const barWidth = (canvas.width / bufferLength) * 2;
      let x = 0;
      for (let i = 0; i < bufferLength; i++) {
        const barHeight = (dataArray[i] / 255) * canvas.height;
        ctx.fillStyle = i % 2 === 0 ? '#38bdf8' : '#6366f1';
        ctx.fillRect(x, canvas.height - barHeight, barWidth, barHeight);
        x += barWidth + 1;
      }
    };
    draw();
  };

  const initAudio = async () => {
    if (!audioCtxRef.current) {
      const ctx = new (window.AudioContext || (window as any).webkitAudioContext)({ sampleRate: DEFAULT_SAMPLE_RATE });
      const analyzer = ctx.createAnalyser();
      analyzer.fftSize = 128;
      analyzerRef.current = analyzer;
      audioCtxRef.current = ctx;
      startVisualizer(analyzer);
    }
    if (audioCtxRef.current.state === 'suspended') await audioCtxRef.current.resume();
    setIsAudioActive(true);
    return audioCtxRef.current;
  };

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setImportFileName(file.name);
    const ctx = await initAudio();
    const arrayBuffer = await file.arrayBuffer();
    try {
      const decodedBuffer = await ctx.decodeAudioData(arrayBuffer);
      setImportedBuffer(decodedBuffer);
      setParams(p => ({ ...p, type: 'sampler', frequency: 440 }));
      showStatus("Sample Loaded");
    } catch (err) {
      alert("Invalid audio file format.");
    }
  };

  const handleSynthesize = async () => {
    try {
      const base64 = await runSynthesis(params, DEFAULT_SAMPLE_RATE, importedBuffer || undefined);
      setCurrentPreview(base64);
      playAudio(base64);
    } catch (err) {
      console.error("Synthesis error", err);
    }
  };

  const handleRandomize = () => {
    setParams(p => ({
      ...p,
      frequency: Math.floor(40 + Math.random() * 1200),
      decay: parseFloat((0.05 + Math.random() * 1.5).toFixed(2)),
      resonance: parseFloat(Math.random().toFixed(2)),
      noiseMix: parseFloat(Math.random().toFixed(2)),
      variation: parseFloat(Math.random().toFixed(2)),
      pitchVariation: parseFloat(Math.random().toFixed(2))
    }));
  };

  const playAudio = async (base64: string) => {
    const ctx = await initAudio();
    if (sourceNodeRef.current) try { sourceNodeRef.current.stop(); } catch(e) {}
    const bytes = decodeBase64(base64);
    const audioBuffer = await decodeAudioData(bytes, ctx);
    const source = ctx.createBufferSource();
    source.buffer = audioBuffer;
    source.connect(analyzerRef.current!);
    analyzerRef.current!.connect(ctx.destination);
    source.start();
    sourceNodeRef.current = source;
  };

  const handleDownloadPreview = async () => {
    if (!currentPreview) return;
    let bytes = decodeBase64(currentPreview);
    
    if (useLooper) {
      const targetDuration = 3; // 3 seconds
      const targetSamples = DEFAULT_SAMPLE_RATE * targetDuration;
      const targetByteLength = targetSamples * 2; // Int16
      const loopedBuffer = new Uint8Array(targetByteLength);
      
      let offset = 0;
      while (offset < targetByteLength) {
        const remaining = targetByteLength - offset;
        const toCopy = Math.min(bytes.length, remaining);
        loopedBuffer.set(bytes.slice(0, toCopy), offset);
        offset += toCopy;
      }
      bytes = loopedBuffer;
    }

    const suffix = useLooper ? '_loop' : '';
    const name = customName.trim() || `${params.type}_${Date.now()}`;
    const filename = `${name.replace(/\s+/g, '_')}${suffix}.wav`;
    
    // Convert modified bytes back to base64 for the saver helper if loop mode changed it
    // Or if not loop mode, we can just use currentPreview. 
    // However, saveOrShareAudio expects PCM base64 input for consistency? 
    // Wait, saveOrShareAudio implementation I wrote expects the raw PCM data encoded as base64 
    // (because it converts to WAV blob for web, or writes direct for native).
    // Actually looking at saveOrShareAudio implementation for WEB:
    // it calls decodeBase64 -> pcmToWav.
    // For NATIVE: it writes the base64 string directly to file.
    // BUT pcmToWav adds the WAV header. 
    // If I write raw PCM base64 to a file on Android named .wav, it won't have a header!
    // I need to ensure saveOrShareAudio writes a VALID WAV file.
    
    // Let's re-read saveOrShareAudio.
    // Web: decodeBase64 -> pcmToWav -> download. Correct.
    // Native: Filesystem.writeFile(data: base64Data). 
    // This writes the raw data. If base64Data is just PCM, the resulting file is PCM, not WAV.
    // I need to construct the WAV file *before* passing it to saveOrShareAudio, 
    // OR update saveOrShareAudio to add the header for Native too.
    
    // Let's update the logic here to always construct a proper WAV base64 string first.
    const wavBlob = pcmToWav(bytes);
    
    // Convert Blob to Base64 for helper
    const reader = new FileReader();
    reader.onloadend = async () => {
      const base64data = (reader.result as string).split(',')[1];
      try {
        await saveOrShareAudio(base64data, filename);
        showStatus(useLooper ? "3s Loop Exported" : "Signal Exported");
      } catch (err) {
        showStatus("Export Failed");
        console.error(err);
      }
    };
    reader.readAsDataURL(wavBlob);
  };

  const handleDownloadAll = async () => {
    if (library.length === 0) return;
    showStatus(`Exporting ${library.length} Objects...`);
    for (let i = 0; i < library.length; i++) {
      const sound = library[i];
      const bytes = decodeBase64(sound.audioData);
      const wavBlob = pcmToWav(bytes);
      
      const filename = `${sound.name.replace(/\s+/g, '_')}.wav`;
      
      // We need to await the FileReader
      await new Promise<void>((resolve) => {
        const reader = new FileReader();
        reader.onloadend = async () => {
          const base64data = (reader.result as string).split(',')[1];
          try {
            await saveOrShareAudio(base64data, filename);
          } catch(e) {
            console.error(e);
          }
          resolve();
        };
        reader.readAsDataURL(wavBlob);
      });

      if (i < library.length - 1) {
        await new Promise(r => setTimeout(r, 400));
      }
    }
    showStatus("Vault Exported Successfully");
  };

  const handleSave = async () => {
    if (!currentPreview) return;
    const newSound: SavedSound = {
      id: crypto.randomUUID(),
      name: customName.trim() || `${params.type}_${Date.now()}`,
      description: `${params.type.toUpperCase()} Engine Output`,
      createdAt: Date.now(),
      audioData: currentPreview,
      params: { ...params }
    };
    await StorageService.saveSound(newSound);
    setLibrary([newSound, ...library]);
    setCurrentPreview(null);
    setCustomName('');
    showStatus("Archived to Vault");
  };

  const handleDelete = async (id: string) => {
    await StorageService.deleteSound(id);
    setLibrary(library.filter(s => s.id !== id));
  };

  return (
    <div className="min-h-screen bg-slate-950 text-slate-50 flex flex-col items-center py-10 px-4">
      <header className="mb-10 text-center space-y-2">
        <h1 className="text-5xl font-black bg-gradient-to-r from-sky-400 via-blue-500 to-indigo-600 bg-clip-text text-transparent tracking-tighter">
          NoiseNest
        </h1>
        <p className="text-slate-600 font-black text-[10px] uppercase tracking-[0.4em]">50-Core Hybrid Synthesis Studio</p>
      </header>

      <main className="w-full max-w-7xl grid grid-cols-1 lg:grid-cols-12 gap-8">
        <div className="lg:col-span-8 space-y-6">
          <section className="bg-slate-900/60 border border-slate-800 rounded-[2rem] p-8 shadow-2xl">
            <div className="flex justify-between items-center mb-6">
               <h2 className="text-xs font-black uppercase tracking-[0.3em] text-slate-500">Engine Vault</h2>
               <button 
                onClick={handleRandomize}
                className="text-[9px] font-black uppercase tracking-widest text-sky-400 hover:text-sky-300 transition-colors"
               >
                 Randomize Params
               </button>
            </div>
            
            <div className="space-y-6 mb-8 max-h-[320px] overflow-y-auto pr-4 custom-scrollbar">
              {Object.entries(ENGINE_CATEGORIES).map(([category, types]) => (
                <div key={category} className="space-y-2">
                  <h3 className="text-[10px] font-black text-slate-600 ml-1">{category}</h3>
                  <div className="flex flex-wrap gap-2">
                    {types.map(t => (
                      <button 
                        key={t}
                        onClick={() => setParams(p => ({ ...p, type: t as EngineType }))}
                        className={`px-3 py-2 rounded-xl text-[10px] font-black uppercase transition-all ${params.type === t ? 'bg-sky-500 text-white shadow-lg shadow-sky-500/30' : 'bg-slate-950 text-slate-500 hover:text-slate-300 border border-slate-800'}`}
                      >
                        {t}
                      </button>
                    ))}
                  </div>
                </div>
              ))}
              <div className="pt-2">
                <button 
                  onClick={() => setParams(p => ({ ...p, type: 'sampler' }))}
                  className={`px-6 py-2 rounded-xl text-[10px] font-black uppercase transition-all flex items-center gap-2 ${params.type === 'sampler' ? 'bg-indigo-600 text-white' : 'bg-slate-950 text-indigo-400 border border-indigo-900/30'}`}
                >
                  <span className="w-1.5 h-1.5 bg-current rounded-full animate-pulse" />
                  Custom Sampler {importedBuffer && `(${importFileName.slice(0,10)}...)`}
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-8 mb-10">
              <div className="space-y-6">
                <ControlGroup label="Fundamental Pitch" value={params.frequency} min={40} max={1500} unit="Hz" onChange={v => setParams(p => ({ ...p, frequency: v }))} />
                <ControlGroup label="Pitch Jitter" value={params.pitchVariation} min={0} max={1} step={0.01} onChange={v => setParams(p => ({ ...p, pitchVariation: v }))} />
                <ControlGroup label="Envelope Decay" value={params.decay} min={0.05} max={2.0} step={0.01} unit="s" onChange={v => setParams(p => ({ ...p, decay: v }))} />
              </div>
              <div className="space-y-6">
                <ControlGroup label="Filter Resonance" value={params.resonance} min={0} max={1} step={0.01} onChange={v => setParams(p => ({ ...p, resonance: v }))} />
                <ControlGroup label="Noise Saturation" value={params.noiseMix} min={0} max={1} step={0.01} onChange={v => setParams(p => ({ ...p, noiseMix: v }))} />
                <ControlGroup label="Texture Mod" value={params.variation} min={0} max={1} step={0.01} onChange={v => setParams(p => ({ ...p, variation: v }))} />
              </div>
            </div>

            <div className="mb-10">
              <div className="h-24 bg-slate-950 rounded-2xl border border-slate-800 overflow-hidden relative group">
                <canvas ref={canvasRef} width={400} height={96} className="w-full h-full" />
                <div className="absolute top-2 left-2 text-[8px] font-black text-slate-700 uppercase tracking-widest">Active Signal</div>
                {!isAudioActive && (
                  <div className="absolute inset-0 flex items-center justify-center bg-slate-950/90 text-[10px] font-black text-sky-500 animate-pulse">
                    Initialize Audio Core
                  </div>
                )}
              </div>
            </div>

            <div className="flex flex-col md:flex-row gap-4">
              <button
                onClick={() => fileInputRef.current?.click()}
                className="py-4 px-6 rounded-2xl font-black text-[10px] uppercase bg-slate-950 text-slate-400 border border-slate-800 hover:border-sky-500/50 hover:text-sky-400 transition-all flex items-center justify-center gap-2"
              >
                <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-8l-4-4m0 0L8 8m4-4v12"/></svg>
                Import Sample
              </button>
              <input ref={fileInputRef} type="file" accept="audio/*" onChange={handleFileUpload} className="hidden" />
              <button
                onClick={handleSynthesize}
                className="flex-1 py-4 rounded-2xl font-black text-lg bg-white text-black hover:bg-sky-400 hover:text-white transition-all transform active:scale-[0.98] shadow-2xl"
              >
                RENDER AUDIO
              </button>
            </div>
          </section>

          {currentPreview && (
            <div className="p-6 bg-slate-900 border border-sky-500/20 rounded-[2rem] flex flex-col items-center gap-6 animate-in slide-in-from-bottom-4 shadow-2xl relative overflow-hidden">
              {statusMsg && (
                <div className="absolute top-0 left-0 right-0 py-1 bg-sky-500 text-black text-[8px] font-black text-center uppercase tracking-[0.5em] animate-pulse">
                  {statusMsg}
                </div>
              )}
              <div className="flex flex-col md:flex-row items-center gap-4 w-full mt-2">
                <button onClick={() => playAudio(currentPreview)} className="w-14 h-14 shrink-0 bg-sky-500 rounded-full flex items-center justify-center shadow-lg active:scale-90 transition-transform"><svg className="w-6 h-6 ml-1 fill-white" viewBox="0 0 20 20"><path d="M10 18a8 8 0 100-16 8 8 0 000 16zM9.555 7.168A1 1 0 008 8v4a1 1 0 001.555.832l3-2a1 1 0 000-1.664l-3-2z" /></svg></button>
                <input type="text" value={customName} onChange={e => setCustomName(e.target.value)} placeholder="Artifact Label..." className="flex-1 w-full bg-slate-950 border border-slate-800 rounded-xl px-5 py-3 font-bold text-sky-400 focus:outline-none focus:ring-1 focus:ring-sky-500/50" />
              </div>
              
              <div className="flex items-center gap-2 self-start ml-2 mb-2">
                <button 
                  onClick={() => setUseLooper(!useLooper)}
                  className={`flex items-center gap-2 px-3 py-1.5 rounded-lg border text-[10px] font-black uppercase transition-all ${useLooper ? 'bg-sky-500/20 border-sky-500 text-sky-400' : 'bg-slate-950 border-slate-800 text-slate-500'}`}
                >
                  <div className={`w-2.5 h-2.5 rounded-full ${useLooper ? 'bg-sky-400 animate-pulse' : 'bg-slate-800'}`} />
                  3s Loop Mode
                </button>
                <span className="text-[8px] font-black text-slate-600 uppercase tracking-widest italic">Repeat signal to fill 3 seconds</span>
              </div>

              <div className="flex flex-col md:flex-row gap-3 w-full">
                <button 
                  onClick={handleDownloadPreview}
                  className="flex-1 py-3 px-6 rounded-xl font-black text-[10px] uppercase bg-slate-800 text-slate-300 border border-slate-700 hover:bg-slate-700 hover:text-white transition-all flex items-center justify-center gap-2"
                >
                  <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-4l-4 4m0 0l-4-4m4 4V4" /></svg>
                  Quick Download
                </button>
                <button onClick={handleSave} className="flex-1 py-3 px-8 bg-white text-black rounded-xl font-black hover:bg-sky-500 hover:text-white transition-all text-[10px] uppercase">
                  Archive to Vault
                </button>
              </div>
            </div>
          )}
        </div>

        <div className="lg:col-span-4 space-y-6">
          <div className="flex items-center justify-between px-2">
            <h2 className="text-xs font-black uppercase tracking-[0.3em] text-slate-500">The Vault</h2>
            <div className="flex items-center gap-2">
              {library.length > 0 && (
                <button 
                  onClick={handleDownloadAll}
                  className="p-1.5 bg-slate-900 border border-slate-800 rounded-lg text-sky-500 hover:bg-sky-500 hover:text-white transition-all"
                  title="Download All as WAV"
                >
                  <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-4l-4 4m0 0l-4-4m4 4V4" /></svg>
                </button>
              )}
              <span className="text-[10px] font-black px-3 py-1 bg-slate-900 border border-slate-800 rounded-full text-slate-600">{library.length} Objects</span>
            </div>
          </div>
          <div className="max-h-[850px] overflow-y-auto pr-2 space-y-3 custom-scrollbar">
            {library.length === 0 ? (
              <div className="py-24 text-center border-2 border-dashed border-slate-900 rounded-[2rem] text-slate-700 font-bold uppercase tracking-widest text-[10px] px-10">Vault is empty.</div>
            ) : (
              library.map(s => <SoundCard key={s.id} sound={s} onDelete={handleDelete} onPlay={(sound) => playAudio(sound.audioData)} />)
            )}
          </div>
        </div>
      </main>

      {statusMsg && !currentPreview && (
         <div className="fixed bottom-10 left-1/2 -translate-x-1/2 px-8 py-3 bg-sky-500 text-black font-black text-[10px] uppercase tracking-widest rounded-full shadow-2xl animate-in fade-in slide-in-from-bottom-5">
           {statusMsg}
         </div>
      )}

      <footer className="mt-auto pt-16 text-[8px] font-black text-slate-800 uppercase tracking-[0.8em] text-center w-full">NoiseNest Laboratory v5.4 • No-AI Synthesis Engine</footer>
      <style>{`.custom-scrollbar::-webkit-scrollbar { width: 4px; } .custom-scrollbar::-webkit-scrollbar-thumb { background: #1e293b; border-radius: 10px; } .no-scrollbar::-webkit-scrollbar { display: none; }`}</style>
    </div>
  );
};

const ControlGroup = ({ label, value, min, max, step = 1, unit = '', onChange }: any) => (
  <div className="space-y-3">
    <div className="flex justify-between items-center text-[9px] font-black uppercase tracking-widest text-slate-500">
      <label>{label}</label>
      <span className="text-sky-500">{value}{unit}</span>
    </div>
    <input type="range" min={min} max={max} step={step} value={value} onChange={e => onChange(parseFloat(e.target.value))} className="w-full h-1 bg-slate-800 rounded-lg appearance-none cursor-pointer accent-sky-500" />
  </div>
);

export default App;