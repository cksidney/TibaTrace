import { useRef, useState } from 'react';

/** Hold the tap guard until the caller has settled the request and updated its recovery gate. */
export function useSingleSubmission() {
  const active = useRef(false);
  const [submitting, setSubmitting] = useState(false);

  async function submit(action: () => Promise<void>) {
    if (active.current) return;
    active.current = true;
    setSubmitting(true);
    try {
      await action();
    } finally {
      active.current = false;
      setSubmitting(false);
    }
  }

  return { submit, submitting };
}
