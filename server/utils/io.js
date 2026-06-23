// ─────────────────────────────────────────────────────────────
//  io.js  —  Socket.IO instance singleton
//
//  Why this file exists:
//  server/index.js creates the io instance AFTER importing routes,
//  which import controllers, which need io. In Node ESM the circular
//  dependency means io would be undefined at import time.
//  Storing the instance here and exporting a getter breaks the cycle:
//    index.js   → calls setIO(io) once the server starts
//    controllers → call getIO() lazily at request time (always defined by then)
// ─────────────────────────────────────────────────────────────

let _io = null;

export function setIO(ioInstance) {
  _io = ioInstance;
}

export function getIO() {
  if (!_io) throw new Error('Socket.IO has not been initialized yet. Call setIO() first.');
  return _io;
}
