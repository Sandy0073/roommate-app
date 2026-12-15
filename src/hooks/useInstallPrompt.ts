import { useEffect, useState } from 'react';
interface BIPEvent extends Event { prompt: () => Promise<void> }
export function useInstallPrompt() {
  const [evt, setEvt] = useState<BIPEvent | null>(null);
  useEffect(() => {
    const on = (e: Event) => { e.preventDefault(); setEvt(e as BIPEvent); };
    const done = () => setEvt(null);
    window.addEventListener('beforeinstallprompt', on); window.addEventListener('appinstalled', done);
    return () => { window.removeEventListener('beforeinstallprompt', on); window.removeEventListener('appinstalled', done); };
  }, []);
  return { canInstall: !!evt, prompt: async () => { if (evt) { await evt.prompt(); setEvt(null); } } };
}
