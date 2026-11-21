export type CameraSide = 'front' | 'back';

export interface CameraChoice {
  facing?: CameraSide;
  deviceId?: string;
}

export interface ActiveCamera {
  current: CameraChoice;
  next: CameraChoice | null;
}

export type CameraFailure = 'permission' | 'blocked' | 'unavailable' | 'insecure' | 'busy';

export interface ScannerCameraProps {
  choice: CameraChoice;
  onReady: (camera: ActiveCamera) => void;
  onError: (reason: CameraFailure) => void;
  onRead: (content: string) => void;
}
