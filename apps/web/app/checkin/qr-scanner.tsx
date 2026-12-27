'use client';

import { useCallback, useEffect, useRef, useState, type ChangeEvent, type FormEvent } from 'react';
import { useRouter } from 'next/navigation';
import jsQR from 'jsqr';
import { parseCheckInQrPayload } from '@cafequest/domain';
import { CameraIcon, QrIcon, UploadIcon } from '../../components/icons';

type ScanStatus = 'idle' | 'starting' | 'scanning' | 'decoding';

export function QrScanner() {
  const router = useRouter();
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const rafRef = useRef<number | null>(null);
  const lastScanRef = useRef<number>(0);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [status, setStatus] = useState<ScanStatus>('idle');
  const [error, setError] = useState<string | null>(null);
  const [manualUrl, setManualUrl] = useState('');

  const stopCamera = useCallback(() => {
    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
    setStatus('idle');
  }, []);

  const handleDecoded = useCallback(
    (raw: string): boolean => {
      const payload = parseCheckInQrPayload(raw);
      if (!payload) {
        setError('Not a CaféQuest counter QR code. Scan the card at the register.');
        return false;
      }
      setError(null);
      stopCamera();
      router.push(
        `/checkin?cafe=${encodeURIComponent(payload.cafeId)}&token=${encodeURIComponent(payload.token)}`
      );
      return true;
    },
    [router, stopCamera]
  );

  // Clean up camera tracks on unmount.
  useEffect(() => {
    return () => {
      if (rafRef.current !== null) cancelAnimationFrame(rafRef.current);
      if (streamRef.current) {
        streamRef.current.getTracks().forEach((t) => t.stop());
        streamRef.current = null;
      }
    };
  }, []);

  const tick = useCallback(() => {
    const video = videoRef.current;
    const canvas = canvasRef.current;
    if (!video || !canvas || !streamRef.current) return;

    const now = performance.now();
    if (video.readyState >= HTMLMediaElement.HAVE_ENOUGH_DATA && now - lastScanRef.current >= 150) {
      lastScanRef.current = now;
      const w = video.videoWidth;
      const h = video.videoHeight;
      if (w > 0 && h > 0) {
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext('2d', { willReadFrequently: true });
        if (ctx) {
          ctx.drawImage(video, 0, 0, w, h);
          const imageData = ctx.getImageData(0, 0, w, h);
          const result = jsQR(imageData.data, w, h, { inversionAttempts: 'dontInvert' });
          if (result?.data && handleDecoded(result.data)) return;
        }
      }
    }
    rafRef.current = requestAnimationFrame(tick);
  }, [handleDecoded]);

  async function startCamera() {
    if (!navigator.mediaDevices?.getUserMedia) {
      setError('Camera access is unavailable in this browser. Upload a QR photo or paste the link below.');
      return;
    }
    setError(null);
    setStatus('starting');
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: { ideal: 'environment' } },
        audio: false,
      });
      streamRef.current = stream;
      const video = videoRef.current;
      if (!video) {
        stream.getTracks().forEach((t) => t.stop());
        streamRef.current = null;
        setStatus('idle');
        return;
      }
      video.srcObject = stream;
      await video.play();
      setStatus('scanning');
      lastScanRef.current = 0;
      rafRef.current = requestAnimationFrame(tick);
    } catch {
      stopCamera();
      setError('Camera permission denied or no camera found. Upload a QR photo or paste the link below.');
    }
  }

  async function handleFileUpload(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    setError(null);
    setStatus('decoding');
    const objectUrl = URL.createObjectURL(file);
    try {
      const img = new Image();
      await new Promise<void>((resolve, reject) => {
        img.onload = () => resolve();
        img.onerror = () => reject(new Error('Could not read that image.'));
        img.src = objectUrl;
      });

      const canvas = canvasRef.current ?? document.createElement('canvas');
      const maxDim = 1280;
      const scale = Math.min(1, maxDim / Math.max(img.naturalWidth || 1, img.naturalHeight || 1));
      const w = Math.max(1, Math.round(img.naturalWidth * scale));
      const h = Math.max(1, Math.round(img.naturalHeight * scale));
      canvas.width = w;
      canvas.height = h;
      const ctx = canvas.getContext('2d', { willReadFrequently: true });
      if (!ctx) throw new Error('Image decoding is unavailable in this browser.');
      ctx.drawImage(img, 0, 0, w, h);
      const imageData = ctx.getImageData(0, 0, w, h);
      const result = jsQR(imageData.data, w, h, { inversionAttempts: 'attemptBoth' });
      if (!result?.data) {
        setError('No QR code detected in that photo. Try a closer, well-lit shot.');
        return;
      }
      handleDecoded(result.data);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not decode that photo.');
    } finally {
      URL.revokeObjectURL(objectUrl);
      setStatus((prev) => (prev === 'decoding' ? 'idle' : prev));
    }
  }

  function submitManual(e: FormEvent) {
    e.preventDefault();
    if (!manualUrl.trim()) return;
    handleDecoded(manualUrl);
  }

  const cameraActive = status === 'starting' || status === 'scanning';

  return (
    <div className="scanner-wrap">
      <div className="scanner-frame" aria-live="polite">
        <video
          ref={videoRef}
          className={cameraActive ? 'scanner-video scanner-video--live' : 'scanner-video'}
          playsInline
          muted
          autoPlay
        />
        <canvas ref={canvasRef} hidden />

        {cameraActive ? (
          <div className="scanner-reticle" aria-hidden="true">
            <span className="corner corner--tl" />
            <span className="corner corner--tr" />
            <span className="corner corner--bl" />
            <span className="corner corner--br" />
          </div>
        ) : (
          <div className="scanner-placeholder">
            <QrIcon size={38} />
            <p style={{ margin: 0 }}>
              {status === 'decoding'
                ? 'Reading QR code…'
                : 'Point your camera at the counter QR card.'}
            </p>
          </div>
        )}
      </div>

      <div className="scanner-actions">
        {cameraActive ? (
          <button type="button" className="btn btn--ghost" onClick={stopCamera}>
            Stop camera
          </button>
        ) : (
          <button
            type="button"
            className="btn"
            onClick={startCamera}
            disabled={status === 'decoding'}
          >
            <CameraIcon size={17} />
            Start camera
          </button>
        )}

        <input
          ref={fileInputRef}
          type="file"
          accept="image/*"
          hidden
          onChange={handleFileUpload}
        />
        <button
          type="button"
          className="btn btn--ghost"
          onClick={() => fileInputRef.current?.click()}
          disabled={status === 'decoding'}
        >
          <UploadIcon size={16} />
          Upload QR photo
        </button>
      </div>

      {error && <p className="error" style={{ margin: 0 }}>{error}</p>}

      <details className="scanner-manual">
        <summary>Or paste a check-in link</summary>
        <form onSubmit={submitManual} className="form" style={{ marginTop: '0.75rem' }}>
          <div className="field">
            <label htmlFor="manual-qr-url">Counter QR URL</label>
            <input
              id="manual-qr-url"
              type="text"
              placeholder="https://.../checkin?cafe=...&token=..."
              value={manualUrl}
              onChange={(e) => {
                setManualUrl(e.target.value);
                if (error) setError(null);
              }}
            />
          </div>
          <button type="submit" disabled={!manualUrl.trim()}>
            Open check-in
          </button>
        </form>
      </details>
    </div>
  );
}
