import { useEffect, useState } from 'react';

// Some mobile browsers support camera capture without supporting a camera permission query.
export function useCameraPermissions() {
  const [permission, setPermission] = useState({ granted: false });
  useEffect(() => {
    let current = true;
    navigator.permissions?.query({ name: 'camera' as PermissionName })
      .then(result => { if (current) setPermission({ granted: result.state === 'granted' }); })
      .catch(() => {});
    return () => { current = false; };
  }, []);

  async function requestPermission() {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ video: true, audio: false });
      stream.getTracks().forEach(track => track.stop());
      setPermission({ granted: true });
      return { granted: true };
    } catch {
      setPermission({ granted: false });
      return { granted: false };
    }
  }
  return [permission, requestPermission] as const;
}
