import { useEffect, useState } from 'preact/hooks';

export function useCommands() {
  const [commands, setCommands] = useState<chrome.commands.Command[]>();

  useEffect(() => {
    let request = 0;
    async function refresh() {
      const current = ++request;
      const commands = await chrome.commands.getAll().catch(() => undefined);
      if (current === request) setCommands(commands);
    }

    void refresh();
    window.addEventListener('focus', refresh);
    return () => {
      request++;
      window.removeEventListener('focus', refresh);
    };
  }, []);

  return commands;
}
