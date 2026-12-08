import { useEffect, useState } from 'preact/hooks';

export function useCommands() {
  const [commands, setCommands] = useState<chrome.commands.Command[]>();

  useEffect(() => {
    let active = true;
    async function refresh() {
      const commands = await chrome.commands.getAll();
      if (active) setCommands(commands);
    }

    void refresh();
    window.addEventListener('focus', refresh);
    return () => {
      active = false;
      window.removeEventListener('focus', refresh);
    };
  }, []);

  return commands;
}
