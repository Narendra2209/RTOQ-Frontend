import { useState } from 'react';
import { checkSignin, syncItems, testConnection } from '../api.js';

const MARK = { true: '✓', false: '✗', null: '?' };

// The Google / Microsoft sign-in for "Quotes from mail": which settings are in the
// backend's .env, and a Check that asks Google or Microsoft whether they are right.
// The backend reads .env again when it is saved, so no restart is needed.
function SignInSetup({ id, setup: before, onRefresh }) {
  const [checking, setChecking] = useState(false);
  const [result, setResult] = useState(null);
  const [error, setError] = useState('');
  // what the last Check found in .env, newer than the page's last status
  const setup = result ? { ...before, ...result, connected: before.connected } : before;

  async function check() {
    setChecking(true);
    setError('');
    try {
      setResult(await checkSignin(id));
    } catch (err) {
      setResult(null);
      setError('Server not reachable: ' + err.message);
    }
    setChecking(false);
    onRefresh();
  }

  const have = [
    `${setup.id_key}: ${setup.id_set ? 'filled in' : 'empty'}`,
    `${setup.secret_key}: ${setup.secret_set ? 'filled in' : 'empty'}`,
    setup.tenant_key ? `${setup.tenant_key}: ${setup.tenant}` : '',
  ].filter(Boolean);

  return (
    <div className="signinsetup">
      <h3>{setup.name} sign-in {setup.connected ? '· connected' : ''}</h3>
      <p>{have.join(' · ')}</p>
      <div className="actions">
        <button className="btn" onClick={check} disabled={checking}>
          {checking ? 'Checking' : `Check ${setup.name} settings`}
        </button>
      </div>
      {error && <p className="bad">{error}</p>}
      {result && (
        <ul className="checks">
          {result.checks.map(c => (
            <li key={c.item} className={c.ok === true ? 'ok' : c.ok === false ? 'bad' : 'unsure'}>
              <b>{MARK[c.ok]} {c.item}</b> {c.text}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

export default function SetupPanel({ open, status, onRefresh }) {
  const [testing, setTesting] = useState(false);
  const [testResult, setTestResult] = useState('');

  const ready = !!status && status.missing.length === 0;

  const setupMsg = testResult || (
    !status ? 'Checking your settings.'
      : ready ? 'Settings look complete. Test it to be sure.'
      : 'Still missing from your .env file: ' + status.missing.join(', ')
  );

  const itemMsg = !status ? 'No items loaded yet.'
    : status.sync.running ? (status.sync.message || 'Pulling items')
    : status.sync.error ? 'Last pull failed: ' + status.sync.error
    : status.items ? status.items.toLocaleString() + ' codes ready for matching.'
    : 'No items loaded. Pull them from MYOB, or drop an items.csv into backend/data.';

  async function test() {
    setTesting(true);
    try {
      const r = await testConnection();
      setTestResult(r.ok ? 'Connected to MYOB.' : 'MYOB said: ' + r.error);
    } catch (err) {
      setTestResult('Server not reachable: ' + err.message);
    }
    setTesting(false);
    onRefresh();
  }

  async function sync() {
    try {
      await syncItems();
    } catch {
      // the next status check shows what happened
    }
    setTimeout(onRefresh, 600);
  }

  return (
    <div id="setup" className={open ? 'open' : ''}>
      <div className="grid">
        <div>
          <h3>MYOB connection</h3>
          <p>{setupMsg}</p>
          <div className="actions">
            <button className="btn" onClick={test} disabled={testing}>
              {testing ? 'Testing' : 'Test connection'}
            </button>
          </div>
        </div>
        <div>
          <h3>Item catalogue</h3>
          <p>{itemMsg}</p>
          <div className="actions">
            <button className="btn" onClick={sync} disabled={!status || status.sync.running || !ready}>
              Pull items from MYOB
            </button>
          </div>
        </div>
      </div>
      {status?.signin && (
        <div className="grid mailsetup">
          {Object.entries(status.signin).map(([id, setup]) => (
            <SignInSetup key={id} id={id} setup={setup} onRefresh={onRefresh} />
          ))}
          <p className="redirect">
            Redirect URI for both, in Google Cloud Console and the Azure app registration
            (platform "Web"): <b>{window.location.origin}</b>. The backend reads its .env again
            when it is saved: no restart needed after filling these in.
          </p>
        </div>
      )}
    </div>
  );
}
