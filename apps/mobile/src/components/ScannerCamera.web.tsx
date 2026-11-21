import React, { useEffect, useRef } from 'react';
import type { CameraChoice, CameraFailure, CameraSide, ScannerCameraProps } from './ScannerCamera.types';

function cameraFailure(error: unknown): CameraFailure {
  const name = error instanceof Error ? error.name : '';
  if (name === 'NotAllowedError' || name === 'SecurityError') return 'permission';
  if (name === 'NotFoundError' || name === 'OverconstrainedError') return 'unavailable';
  return 'busy';
}

export default function ScannerCamera({ choice, onReady, onError, onRead }: ScannerCameraProps) {
  const videoRef = useRef<HTMLVideoElement>(null);

  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;
    if (!navigator.mediaDevices?.getUserMedia) {
      onError(window.isSecureContext ? 'unavailable' : 'insecure');
      return;
    }

    let closed = false;
    let stream: MediaStream | undefined;
    let timer: ReturnType<typeof setTimeout>;
    function scanFrame(read: (source: HTMLVideoElement) => string | undefined) {
      if (closed || !video) return;
      try {
        const content = read(video);
        if (content) {
          onRead(content);
          return;
        }
        timer = setTimeout(() => scanFrame(read), 220);
      } catch {
        onError('busy');
      }
    }

    async function start() {
      if (!video) return;
      const mode = choice.facing === 'front' ? 'user' : 'environment';
      // Prefer the rear camera on first entry. An explicit switch must open the requested lens.
      const select = choice.deviceId ? { deviceId: { exact: choice.deviceId } } :
        { facingMode: choice.facing ? { exact: mode } : { ideal: 'environment' } };
      stream = await navigator.mediaDevices.getUserMedia({
        audio: false, video: { ...select, width: { ideal: 1280 }, height: { ideal: 720 } },
      });
      if (closed) { stream.getTracks().forEach(track => track.stop()); return; }
      const track = stream.getVideoTracks()[0];
      track.onended = () => { if (!closed) onError('unavailable'); };
      video.srcObject = stream;
      await video.play();
      const [decoder, devices] = await Promise.all([
        import('../services/read-camera-frame'),
        navigator.mediaDevices.enumerateDevices?.().catch(() => []) ?? [],
      ]);
      if (closed) return;

      const { facingMode, deviceId } = track.getSettings();
      const side: CameraSide | undefined = facingMode === 'user' ? 'front' :
        facingMode === 'environment' ? 'back' : choice.facing;
      const cameras = devices.filter(device => device.kind === 'videoinput');
      let next: CameraChoice | null = null;
      if (cameras.length !== 1 && side) {
        next = { facing: side === 'front' ? 'back' : 'front' };
      } else if (cameras.length > 1) {
        const index = cameras.findIndex(device => device.deviceId === deviceId);
        const nextId = cameras[(index + 1) % cameras.length].deviceId;
        if (nextId && nextId !== deviceId) next = { deviceId: nextId };
      }
      video.style.transform = side === 'front' ? 'scaleX(-1)' : '';
      const read = decoder.createFrameReader();
      onReady({ current: { facing: side, deviceId }, next });
      scanFrame(read);
    }

    start().catch(error => { if (!closed) onError(cameraFailure(error)); });
    return () => {
      closed = true;
      clearTimeout(timer);
      stream?.getTracks().forEach(track => track.stop());
      video.srcObject = null;
    };
  }, [choice, onReady, onError, onRead]);

  return <video ref={videoRef} muted autoPlay playsInline aria-hidden="true"
    style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', objectFit: 'cover' }} />;
}
