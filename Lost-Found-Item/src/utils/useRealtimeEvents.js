import { useEffect, useRef } from 'react';
import { getApiBase } from './api';

const EVENT_NAMES = [
  'post:created',
  'post:updated',
  'post:deleted',
  'post:liked',
  'post:commented',
  'item:created',
  'item:deleted',
  'chat:message',
  'chat:updated',
];

export const useRealtimeEvents = (handlers = {}, enabled = true) => {
  const handlersRef = useRef(handlers);

  useEffect(() => {
    handlersRef.current = handlers;
  }, [handlers]);

  useEffect(() => {
    if (!enabled || typeof EventSource === 'undefined') return undefined;

    const es = new EventSource(`${getApiBase()}/events`, { withCredentials: true });
    const listeners = [];

    for (const eventName of EVENT_NAMES) {
      const fn = (event) => {
        const handler = handlersRef.current?.[eventName];
        if (!handler) return;
        try {
          const payload = event.data ? JSON.parse(event.data) : {};
          handler(payload);
        } catch {
          // Ignore malformed event payloads
        }
      };
      es.addEventListener(eventName, fn);
      listeners.push([eventName, fn]);
    }

    return () => {
      for (const [eventName, fn] of listeners) {
        es.removeEventListener(eventName, fn);
      }
      es.close();
    };
  }, [enabled]);
};
