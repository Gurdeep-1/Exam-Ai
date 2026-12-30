// Camera and microphone checks use the current stream only. No samples are retained.
export function trackUsable(track?: MediaStreamTrack) {
  return !!track && track.readyState === 'live' && track.enabled && !track.muted;
}

export function soundLevel(samples: Uint8Array): number {
  if (!samples.length) return 0;
  let power = 0;
  for (const sample of samples) power += ((sample - 128) / 128) ** 2;
  return Math.sqrt(power / samples.length);
}

export function microphoneMeter(stream: MediaStream) {
  const track = stream.getAudioTracks()[0];
  if (!track) throw new Error('No audio track');
  const context = new AudioContext();
  const analyser = context.createAnalyser();
  analyser.fftSize = 2048;
  const samples = new Uint8Array(analyser.fftSize);
  const source = context.createMediaStreamSource(stream);
  source.connect(analyser);

  const resume = () => {
    if (context.state === 'suspended') void context.resume().catch(() => {});
  };
  resume();
  window.addEventListener('pointerdown', resume);
  window.addEventListener('keydown', resume);
  return {
    read() {
      if (context.state !== 'running' || !trackUsable(track)) return null;
      analyser.getByteTimeDomainData(samples);
      return soundLevel(samples);
    },
    close() {
      window.removeEventListener('pointerdown', resume);
      window.removeEventListener('keydown', resume);
      source.disconnect();
      void context.close().catch(() => {});
    },
  };
}
