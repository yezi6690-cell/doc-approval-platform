export interface SubmissionEventPayload {
  type: 'UPDATED';
  submissionId: string;
  action: string;
  at: string;
}

type SubmissionEventListener = (event: SubmissionEventPayload) => void;

class SubmissionEventBus {
  private readonly listeners = new Map<string, Set<SubmissionEventListener>>();

  subscribe(submissionId: string, cb: SubmissionEventListener): () => void {
    let set = this.listeners.get(submissionId);
    if (!set) {
      set = new Set<SubmissionEventListener>();
      this.listeners.set(submissionId, set);
    }
    set.add(cb);

    return () => {
      const current = this.listeners.get(submissionId);
      if (!current) return;
      current.delete(cb);
      if (current.size === 0) {
        this.listeners.delete(submissionId);
      }
    };
  }

  emit(submissionId: string, action: string) {
    const set = this.listeners.get(submissionId);
    if (!set) return;
    const payload: SubmissionEventPayload = {
      type: 'UPDATED',
      submissionId,
      action,
      at: new Date().toISOString(),
    };
    for (const cb of set) {
      try {
        cb(payload);
      } catch {
        // Ignore closed SSE subscriber
      }
    }
  }
}

const globalForSubEvents = globalThis as unknown as {
  __campusSubmissionEventBus?: SubmissionEventBus;
};

export function getSubmissionEventBus(): SubmissionEventBus {
  if (!globalForSubEvents.__campusSubmissionEventBus) {
    globalForSubEvents.__campusSubmissionEventBus = new SubmissionEventBus();
  }
  return globalForSubEvents.__campusSubmissionEventBus;
}

export function emitSubmissionUpdated(submissionId: string, action: string) {
  getSubmissionEventBus().emit(submissionId, action);
}
