// Keep logout synchronous without loading Socket.IO on the public pages.
import type { Socket } from 'socket.io-client';

export let socket: Socket | null = null;

export function connectSocket(open: () => Socket) {
  return socket ??= open();
}

export function disconnectSocket() {
  socket?.disconnect();
  socket = null;
}
