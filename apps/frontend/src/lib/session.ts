export interface RoomSession {
  id: string;
  name: string;
  roomId: string;
}

const SESSION_KEY = "codecanvas_session";

export function saveSession(session: RoomSession): void {
  try {
    sessionStorage.setItem(SESSION_KEY, JSON.stringify(session));
  } catch {
    // Ignore storage quota/availability errors
  }
}

export function loadSession(expectedRoomId?: string): RoomSession | null {
  try {
    const raw = sessionStorage.getItem(SESSION_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<RoomSession>;
    if (!parsed.id || !parsed.name || !parsed.roomId) return null;
    if (expectedRoomId && parsed.roomId !== expectedRoomId) return null;
    return { id: parsed.id, name: parsed.name, roomId: parsed.roomId };
  } catch {
    return null;
  }
}

export function clearSession(): void {
  try {
    sessionStorage.removeItem(SESSION_KEY);
  } catch {
    // Ignore storage errors
  }
}
