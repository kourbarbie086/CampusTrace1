import { EventEmitter } from 'node:events';
import { canAccessHostelFeed } from './permissions.js';

export const realtimeBus = new EventEmitter();
realtimeBus.setMaxListeners(200);

export const emitRealtimeEvent = (type, payload = {}) => {
  realtimeBus.emit('event', {
    type,
    payload,
    timestamp: new Date().toISOString(),
  });
};

const shouldDeliverToUser = (user, event) => {
  const { type, payload } = event;
  if (!user) return false;

  if (type.startsWith('post:')) {
    if (payload.module === 'hostel') {
      const access = canAccessHostelFeed(user, payload.hostel || '');
      return access.allowed;
    }
    return true;
  }

  if (type.startsWith('chat:')) {
    const participants = Array.isArray(payload.participants) ? payload.participants : [];
    const isParticipant = participants.includes(user.rollNumber);
    if (payload.chatType === 'direct') {
      return isParticipant;
    }
    return isParticipant || user.role === 'admin';
  }

  return true;
};

export const createSseHandler = () => (req, res) => {
  res.writeHead(200, {
    'Content-Type': 'text/event-stream',
    'Cache-Control': 'no-cache, no-transform',
    Connection: 'keep-alive',
    'X-Accel-Buffering': 'no',
  });

  const sendEvent = (eventName, data) => {
    res.write(`event: ${eventName}\n`);
    res.write(`data: ${JSON.stringify(data)}\n\n`);
  };

  sendEvent('connected', { rollNumber: req.user.rollNumber, role: req.user.role });

  const onEvent = (event) => {
    if (!shouldDeliverToUser(req.user, event)) return;
    sendEvent(event.type, event.payload);
  };

  realtimeBus.on('event', onEvent);

  const heartbeat = setInterval(() => {
    res.write(': heartbeat\n\n');
  }, 25000);

  req.on('close', () => {
    clearInterval(heartbeat);
    realtimeBus.off('event', onEvent);
  });
};
