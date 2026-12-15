import { useCallback, useEffect, useRef, useState } from 'react';
import {
  disconnectSignin, extractDocument, fetchMailDocument, getMail, mailDocumentUrl, signinLoginUrl,
} from '../api.js';
import { fmt } from '../utils.js';

// "Quotes from mail": whether the backend is connected to the mailbox it reads quote
// requests from, and each mail with a roof report next to its quote number
// (src/mailbox.js on the backend). The quote is made on its own when it can be;
// when it can't, "Make the quote" opens the roof report here for a person to do it, and
// that quote's number goes next to the mail too.
// The mailboxes are the accounts connected with "Connect Google" and "Connect Microsoft"
// (src/signin.js on the backend); both are read when both are connected.
const RESULTS = {
  quoted: { cls: 'ok', label: 'Quote created' },
  not_quoted: { cls: 'bad', label: 'No quote yet: make it by hand' },
  waiting: { cls: 'wait', label: 'Waiting for MYOB' },
  nothing: { cls: 'quiet', label: 'Nothing to quote' },
  ignored: { cls: 'quiet', label: 'Not read' },
};
const REFRESH_MS = 15000;
const CONNECTING_REFRESH_MS = 3000; // just connected: show the first look as soon as it's done

const NAMES = { google: 'Google', microsoft: 'Microsoft', password: 'the password in .env' };

// What the sign-in said, from the address the backend sent the browser back to
// (?signed_in=google or ?signin_error=...). Read once, when the page loads, and taken
// off the address so a reload doesn't show it again.
const SIGN_IN = (() => {
  const q = new URLSearchParams(window.location.search);
  const ok = q.get('signed_in') || '';
  const error = q.get('signin_error') || '';
  if (!ok && !error) return null;
  q.delete('signed_in');
  q.delete('signin_error');
  const rest = q.toString();
  window.history.replaceState(null, '', window.location.pathname + (rest ? '?' + rest : '') + window.location.hash);
  return ok
    ? { good: true, text: `${NAMES[ok] || ok} connected. New mail with a roof report is quoted from now on.` }
    : { good: false, text: 'Not connected: ' + error };
})();

function when(iso) {
  const d = iso ? new Date(iso) : null;
  return d && !Number.isNaN(d.getTime())
    ? d.toLocaleString(undefined, { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' })
    : '';
}

// One line per mailbox read: connected, connecting, or what is wrong.
function Mailbox({ box }) {
  let dot = 'dot';
  let text;
  const name = `${box.mailbox} (${NAMES[box.how] || box.how})`;
  if (!box.last_check) {
    text = `Connecting to ${name}`;
  } else if (box.connected && !box.error) {
    dot = 'dot on';
    text = `Connected to ${name}`;
  } else if (box.connected) {
    dot = 'dot off';
    text = `Connected to ${name}, but: ${box.error}`;
  } else {
    dot = 'dot off';
    text = `Not connected: ${box.error}`; // the error names the mailbox
  }
  return <p className={'conn' + (dot === 'dot off' ? ' bad' : '')}><span className={dot} />{text}</p>;
}

function Connection({ mail }) {
  const boxes = mail.mailboxes || [];
  const expired = mail.expired || [];
  const canConnect = Object.values(mail.signin || {}).some(s => s.available);
  const from = mail.senders?.length ? 'Only mail from ' + mail.senders.join(', ') : 'Mail from anyone';
  return (
    <>
      {mail.checking === false && <p className="conn"><span className="dot" />Off. MAIL_CHECK_SECONDS is 0 in the backend's .env file.</p>}
      {mail.checking !== false && boxes.length === 0 && expired.length === 0 && (
        <p className="conn"><span className="dot" />
          {canConnect
            ? 'Off. Connect the mailbox that roof reports are mailed to.'
            : "Off. Fill in the MAIL_ settings in the backend's .env file and restart it."}
        </p>
      )}
      {expired.map(text => <p key={text} className="conn bad"><span className="dot off" />{text}</p>)}
      {boxes.map(box => <Mailbox key={box.how + box.mailbox} box={box} />)}
      {mail.on && (
        <p className="sub">
          {from} · looks every {mail.every_seconds}s
          {mail.last_check ? ' · last looked ' + when(mail.last_check) : ''}
        </p>
      )}
    </>
  );
}

// "Connect Google" / "Connect Microsoft": sign in to the mailbox once, and it is read from
// then on. One of each can be connected at a time.
function SignIn({ id, signin, onChange }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  if (!signin) return null;
  if (!signin.available) {
    // Shown as soon as the two settings are saved in .env (it is read again, no restart)
    return (
      <div className="signin">
        <button className="btn" disabled>Connect {signin.name}</button>
        <span>
          Fill in {signin.id_key} and {signin.secret_key} in the backend's .env first
          (Setup, top right, checks them).
        </span>
      </div>
    );
  }

  async function disconnect() {
    if (!window.confirm(`Stop reading mail from ${signin.account}?`)) return;
    setBusy(true);
    try {
      await disconnectSignin(id);
      setError('');
    } catch (err) {
      setError(err.message);
    }
    setBusy(false);
    onChange();
  }

  if (signin.account) {
    return (
      <div className="signin">
        <span>Signed in with {signin.name} as <b>{signin.account}</b></span>
        <button className="linkish" onClick={disconnect} disabled={busy}>
          {busy ? 'Disconnecting' : 'Disconnect'}
        </button>
        {error && <span className="conn bad">{error}</span>}
      </div>
    );
  }
  return (
    <div className="signin">
      <a className="btn primary" href={signinLoginUrl(id)}>Connect {signin.name}</a>
      <span>
        {id === 'microsoft' ? 'Outlook.com, Hotmail or Microsoft 365 mailbox' : 'Gmail or Google Workspace mailbox'}
      </span>
    </div>
  );
}

function SignIns({ mail, onChange }) {
  if (mail.checking === false) return null;
  return Object.entries(mail.signin || {}).map(([id, s]) => (
    <SignIn key={id} id={id} signin={s} onChange={onChange} />
  ));
}

// The mail: who sent it, and the roof report that came with it (opens in a new tab).
function MailCell({ row }) {
  return (
    <>
      <div className="subj">{row.subject || '(no subject)'}</div>
      <div className="small">{row.from}</div>
      {row.file && (
        <div className="small">
          Roof report:{' '}
          {row.document
            ? <a href={mailDocumentUrl(row.id)} target="_blank" rel="noreferrer">{row.file}</a>
            : row.file}
        </div>
      )}
      {(row.site || row.named) && (
        <div className="small">{[row.site, row.named].filter(Boolean).join(' · ')}</div>
      )}
    </>
  );
}

// The quote for that mail: its number, made on its own or by a person, or what is in the way.
function Result({ row, onMake, opening }) {
  const res = RESULTS[row.status] || { cls: 'quiet', label: row.status };
  if (row.status === 'quoted') {
    const more = [row.rows ? row.rows + ' rows' : '', row.total != null ? 'total ' + fmt(row.total) : '']
      .filter(Boolean).join(' · ');
    return (
      <div className={'res ' + res.cls}>
        <div className="qn num">{row.quote}</div>
        <div>for {row.customer}</div>
        {more && <div className="small">{more}</div>}
        <div className="small">{row.by === 'hand' ? 'Made by hand on this page' : 'Made from the mail on its own'}</div>
      </div>
    );
  }
  return (
    <div className={'res ' + res.cls}>
      <b>{res.label}</b>
      {row.message && <div className="small">{row.message}</div>}
      {row.status === 'not_quoted' && row.document && (
        <button className="btn primary make" onClick={() => onMake(row)} disabled={!!opening}>
          {opening === row.id ? <><span className="spin" />Opening</> : 'Make the quote'}
        </button>
      )}
    </div>
  );
}

// `onOpen(file, data, mail)`: "Make the quote" read the mail's roof report; open it to quote.
export default function MailPanel({ onOpen }) {
  const [mail, setMail] = useState(null);
  const [error, setError] = useState('');
  const [opening, setOpening] = useState(''); // the row whose roof report is being read
  const [openError, setOpenError] = useState('');
  const timer = useRef(null);
  const live = useRef(true);
  const loads = useRef(0); // only the latest load sets the next one going

  const load = useCallback(async () => {
    clearTimeout(timer.current);
    const n = ++loads.current;
    let next = REFRESH_MS;
    try {
      const m = await getMail();
      if (live.current) { setMail(m); setError(''); }
      if ((m.mailboxes || []).some(b => !b.last_check)) next = CONNECTING_REFRESH_MS;
    } catch (err) {
      if (live.current) setError(err.message);
    }
    if (live.current && n === loads.current) timer.current = setTimeout(load, next);
  }, []);

  useEffect(() => {
    live.current = true;
    load();
    return () => { live.current = false; clearTimeout(timer.current); };
  }, [load]);

  // "Make the quote": the mail's roof report, read the same way as a PDF dropped on the page
  async function make(row) {
    setOpening(row.id);
    setOpenError('');
    try {
      const file = await fetchMailDocument(row);
      const data = await extractDocument(file);
      onOpen(file, data, { id: row.id, subject: row.subject, from: row.from });
    } catch (err) {
      setOpenError(`The roof report from "${row.subject || row.file}" could not be opened: ${err.message}`);
      setOpening('');
    }
  }

  if (!mail && !error) return null;

  return (
    <section id="mail">
      <h2>Quotes from mail</h2>
      {SIGN_IN && <p className={'msg' + (SIGN_IN.good ? ' good' : '')}>{SIGN_IN.text}</p>}
      {mail ? <Connection mail={mail} /> : <p className="conn bad"><span className="dot off" />Not known: {error}</p>}
      {mail && <SignIns mail={mail} onChange={load} />}
      {openError && <p className="msg">{openError}</p>}

      {mail && mail.log.length > 0 && (
        <table>
          <thead>
            <tr><th>Received</th><th>Mail with the roof report</th><th className="quote">Quote number</th></tr>
          </thead>
          <tbody>
            {mail.log.map(row => (
              <tr key={row.id}>
                <td className="when">{when(row.received) || when(row.checked)}</td>
                <td><MailCell row={row} /></td>
                <td className="quote"><Result row={row} onMake={make} opening={opening} /></td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      {mail && mail.on && mail.log.length === 0 && (
        <p className="empty">
          No mail with a roof report {mail.senders?.length ? 'from ' + mail.senders.join(', ') + ' ' : ''}yet.
          Each one is listed here once it has been read, with its quote number next to it.
        </p>
      )}
    </section>
  );
}
