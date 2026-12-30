import { useEffect, useState } from 'react';
import { isDemo } from './api';
import { GroupPage } from './GroupPage';
import { Home } from './Home';

// Hash-Routing: funktioniert auf GitHub Pages, und die Gruppen-ID landet nicht in Server-Logs.
const groupIdFromHash = () => location.hash.match(/^#\/g\/([\w-]+)$/)?.[1] ?? null;

export function App() {
  const [groupId, setGroupId] = useState(groupIdFromHash);
  useEffect(() => {
    const onChange = () => {
      setGroupId(groupIdFromHash());
      scrollTo(0, 0);
    };
    addEventListener('hashchange', onChange);
    return () => removeEventListener('hashchange', onChange);
  }, []);

  return (
    <>
      {isDemo && (
        <p className="demo-banner">
          <strong>Demo-Modus:</strong> Alles bleibt in diesem Browser. Einladungslinks funktionieren erst mit
          verbundenem Google Sheet.
        </p>
      )}
      {groupId ? <GroupPage key={groupId} groupId={groupId} /> : <Home />}
    </>
  );
}
