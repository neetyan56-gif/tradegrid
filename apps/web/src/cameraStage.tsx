import { useEffect, useRef, useState, type ReactNode } from 'react';
import { CameraOff, SwitchCamera, Zap, ZapOff } from 'lucide-react';
import type { Shot } from './photoQueue';

const LONG_SIDE = 2560;
const THUMB_SIDE = 480;
async function draw(source: CanvasImageSource, width: number, height: number, side: number, quality: number, background?: string) {
  const scale = Math.min(1, side / Math.max(width, height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(width * scale);
  canvas.height = Math.round(height * scale);
  const context = canvas.getContext('2d')!;
  if (background) { context.fillStyle = background; context.fillRect(0, 0, canvas.width, canvas.height); }
  context.drawImage(source, 0, 0, canvas.width, canvas.height);
  const blob = await new Promise<Blob | null>(resolve => canvas.toBlob(resolve, 'image/jpeg', quality));
  if (!blob) throw new Error('This browser could not make a photo. Try again.');
  return blob;
}
/** Redrawing the picture also leaves behind anything hidden in it, such as where it was taken. */
const toShot = async (source: CanvasImageSource, width: number, height: number): Promise<Shot> => ({ takenAt: new Date().toISOString(), photo: await draw(source, width, height, LONG_SIDE, 0.85), thumb: await draw(source, width, height, THUMB_SIDE, 0.75) });

const readImage = (file: File) => createImageBitmap(file).catch(() => { throw new Error('This file is not a photo TradeGrid can read.'); });
/** A chosen file as a plain JPEG. See-through parts turn white instead of black. */
export async function pictureFrom(file: File, side = LONG_SIDE) { const image = await readImage(file); return draw(image, image.width, image.height, side, 0.85, 'white'); }

type Problem = 'unsupported' | 'denied' | 'missing' | 'busy';
const PROBLEMS: Record<Problem, [string, string]> = {
  denied: ['Camera access is blocked', 'Allow the camera for TradeGrid: open the site settings next to the address, set Camera to Allow, then try again. TradeGrid uses the camera only while this screen is open.'],
  missing: ['No camera found', 'Connect a camera, or open TradeGrid on a phone.'],
  busy: ['The camera is not responding', 'Another app may be using it. Close that app, then try again.'],
  unsupported: ['This browser has no live camera', 'Update it, or open TradeGrid in Safari, Chrome, Edge or Firefox.'],
};
const problemOf = (e: unknown): Problem => ({ NotAllowedError: 'denied', SecurityError: 'denied', NotFoundError: 'missing', OverconstrainedError: 'missing', NotSupportedError: 'unsupported' } as Record<string, Problem>)[(e as Error).name] ?? 'busy';
const round = 'grid size-12 cursor-pointer place-items-center rounded-full bg-white/15 hover:bg-white/25 disabled:opacity-40';

/** The live picture and its controls. The camera is on only while this is on screen and the page is in view. */
export function CameraStage({ onShot, corner }: { onShot: (shot: Shot) => void; corner?: ReactNode }) {
  const video = useRef<HTMLVideoElement>(null);
  const track = useRef<MediaStreamTrack>(null);
  const [facing, setFacing] = useState<'environment' | 'user'>('environment');
  const [visible, setVisible] = useState(!document.hidden);
  const [turn, setTurn] = useState(0);
  const [state, setState] = useState<'starting' | 'ready' | Problem>('starting');
  const [several, setSeveral] = useState(false);
  const [flash, setFlash] = useState<boolean | null>(null); // null: this camera has no light the browser can switch on
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => { const change = () => setVisible(!document.hidden); document.addEventListener('visibilitychange', change); return () => document.removeEventListener('visibilitychange', change); }, []);
  useEffect(() => {
    if (!visible) return;
    if (!navigator.mediaDevices?.getUserMedia) { setState('unsupported'); return; }
    let stream: MediaStream | undefined;
    let active = true;
    setState('starting'); setFlash(null);
    void (async () => {
      try {
        stream = await navigator.mediaDevices.getUserMedia({ audio: false, video: { facingMode: { ideal: facing }, width: { ideal: LONG_SIDE }, height: { ideal: 1440 } } });
        if (!active) return stream.getTracks().forEach(t => t.stop());
        track.current = stream.getVideoTracks()[0]!;
        track.current.onended = () => { if (active) setState('busy'); };
        if ((track.current.getCapabilities?.() as { torch?: boolean } | undefined)?.torch) setFlash(false);
        video.current!.srcObject = stream;
        await video.current!.play();
        const devices = await navigator.mediaDevices.enumerateDevices();
        if (active) { setSeveral(devices.filter(d => d.kind === 'videoinput').length > 1); setState('ready'); }
      } catch (e) { if (active) setState(problemOf(e)); }
    })();
    return () => { active = false; stream?.getTracks().forEach(t => t.stop()); };
  }, [facing, visible, turn]);

  const take = async (work: () => Promise<Shot>) => {
    setBusy(true); setError('');
    try { onShot(await work()); } catch (e) { setError((e as Error).message); } finally { setBusy(false); }
  };
  const light = async () => { try { await track.current!.applyConstraints({ advanced: [{ torch: !flash } as MediaTrackConstraintSet] }); setFlash(!flash); } catch { setFlash(null); } };
  const problem = state !== 'starting' && state !== 'ready' ? PROBLEMS[state] : null;
  return <>
    <div className="relative min-h-0 flex-1 overflow-hidden bg-black">
      <video ref={video} playsInline muted aria-label="Live camera picture" className={`size-full object-contain ${facing === 'user' ? '-scale-x-100' : ''} ${problem ? 'invisible' : ''}`} />
      {state === 'starting' && <p role="status" className="absolute inset-0 grid place-items-center text-slate-300">Starting the camera…</p>}
      {problem && <div role="alert" className="absolute inset-0 grid place-items-center overflow-y-auto p-6"><div className="max-w-sm text-center"><CameraOff size={36} aria-hidden className="mx-auto text-slate-400" /><h2 className="mt-4 text-lg font-semibold">{problem[0]}</h2><p className="mt-2 text-sm text-slate-300">{problem[1]}</p>
        <div className="mt-5 flex flex-wrap justify-center gap-2">{state !== 'unsupported' && <button type="button" className="button-quiet text-midnight" onClick={() => setTurn(n => n + 1)}>Try again</button>}
          <label className="button-quiet cursor-pointer text-midnight focus-within:outline-3 focus-within:outline-emerald-brand">Use the phone’s camera app<input type="file" accept="image/*" capture="environment" className="sr-only" onChange={e => { const file = e.target.files?.[0]; e.target.value = ''; if (file) void take(async () => { const image = await readImage(file); return toShot(image, image.width, image.height); }); }} /></label></div>
        <p className="mt-3 text-xs text-slate-400">Some phones keep their own copy of photos taken that way.</p></div></div>}
      {error && <p role="alert" className="absolute inset-x-4 bottom-4 rounded-lg bg-red-50 p-3 text-sm text-red-900">{error}</p>}
      {flash !== null && state === 'ready' && <button type="button" aria-pressed={flash} aria-label="Flash light" className={`${round} absolute top-3 right-3 bg-black/50`} onClick={() => void light()}>{flash ? <Zap size={22} aria-hidden /> : <ZapOff size={22} aria-hidden />}</button>}
    </div>
    <div className="grid grid-cols-3 items-center px-6 py-4"><div className="flex justify-start">{corner}</div>
      <button type="button" aria-label="Take photo" disabled={state !== 'ready' || busy} className="mx-auto grid size-18 cursor-pointer place-items-center rounded-full border-4 border-white p-1 disabled:cursor-not-allowed disabled:opacity-40" onClick={() => void take(() => toShot(video.current!, video.current!.videoWidth, video.current!.videoHeight))}><span className="size-full rounded-full bg-emerald-brand" /></button>
      <div className="flex justify-end">{several && <button type="button" aria-label={facing === 'user' ? 'Use the back camera' : 'Use the front camera'} className={round} disabled={state === 'starting'} onClick={() => setFacing(facing === 'user' ? 'environment' : 'user')}><SwitchCamera size={22} aria-hidden /></button>}</div></div>
  </>;
}
/** A picture held in memory, released when it leaves the screen. */
export function BlobImage({ blob, alt, className }: { blob: Blob; alt: string; className: string }) {
  const [url, setUrl] = useState<string>();
  useEffect(() => { const next = URL.createObjectURL(blob); setUrl(next); return () => URL.revokeObjectURL(next); }, [blob]);
  return url ? <img src={url} alt={alt} className={className} /> : null;
}
