import { useEffect, useState, type RefObject } from 'react';
import { trackUsable } from '../utils/mediaChecks';
import { socketService } from '../services/socketService';

// A proctor can only receive frames while the student has enabled sharing in this tab.
export function useCameraSharing(attemptId: string, video: RefObject<HTMLVideoElement>, enabled: boolean) {
  const [sharing, setSharing] = useState(false);
  useEffect(() => {
    if (!enabled) {
      setSharing(false);
      return;
    }
    const socket = socketService.getSocket();
    if (!socket) return;
    const canvas = document.createElement('canvas');
    canvas.width = 320;
    canvas.height = 240;
    const ctx = canvas.getContext('2d');
    const provide = (request: { attemptId: string }, reply: (frame: string | null) => void) => {
      const source = video.current;
      const stream = source?.srcObject;
      if (!sharing || request.attemptId !== attemptId || !ctx || !source || source.readyState < 2 ||
          !(stream instanceof MediaStream) || !trackUsable(stream.getVideoTracks()[0])) {
        reply(null);
        return;
      }
      ctx.drawImage(source, 0, 0, canvas.width, canvas.height);
      reply(canvas.toDataURL('image/jpeg', 0.65));
    };
    socket.on('preview:frame', provide);
    return () => {
      socket.off('preview:frame', provide);
    };
  }, [attemptId, enabled, video, sharing]);
  return { sharing: enabled && sharing, setSharing };
}

export function useCameraPreview(examId: string, studentId?: string) {
  const [frame, setFrame] = useState<{ studentId: string; examId: string; url: string } | null>(null);
  useEffect(() => {
    setFrame(null);
    const socket = socketService.getSocket();
    if (!studentId || !socket) return;
    let stopped = false;
    let timer: number;
    const request = () => {
      if (document.hidden || !socket.connected) {
        setFrame(null);
        timer = window.setTimeout(request, 1000);
        return;
      }
      socket
        .timeout(2500)
        .emit('preview:request', { examId, studentId }, (err: Error | null, url?: string) => {
          if (stopped) return;
          setFrame(!err && url ? { examId, studentId, url } : null);
          timer = window.setTimeout(request, url ? 330 : 1200);
        });
    };
    request();
    return () => {
      stopped = true;
      clearTimeout(timer);
    };
  }, [examId, studentId]);
  return frame && frame.studentId === studentId && frame.examId === examId ? frame.url : null;
}
