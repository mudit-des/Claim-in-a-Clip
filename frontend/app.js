// Claim in a Clip: ACKO home -> Claims tab -> talk to Asha (voice) -> live video survey -> review -> done.
// Voice call and survey guidance are live (OpenAI Realtime). Policy car is demo data; no AI damage or price estimate is shown.
(function () {
  const { createElement: h, useState } = React;
  const { Home, Claims, NameScreen } = window.CIC_Home;
  const { Session } = window.CIC_Session;
  const { History } = window.CIC_Hist;
  const { Track } = window.CIC_ClaimView;

  // Every app open starts fresh: nothing from an earlier visit is kept (name, conversation, claim, documents).
  // Only the demo access token, the debug switch and the Live/Demo choice survive, so the link keeps working. The name is asked every time.
  try { Object.keys(localStorage).filter(k => k !== 'cic_demo_token' && k !== 'cic_debug' && k !== 'cic_openai_key' && k !== 'cic_mode').forEach(k => localStorage.removeItem(k)); sessionStorage.clear(); } catch (e) {}
  window.CIC_Hist.preview('fresh');

  function App() {
    const [name, setName] = useState('');                 // asked on every open, kept in memory only
    const [screen, setScreen] = useState('name');
    const saveName = (n) => { setName(n); setScreen('home'); };
    const [run, setRun] = useState(0); // remount key for a fresh call
    const [returning, setReturning] = useState(null), [view, setView] = useState({ from: 'claims' }), [resume, setResume] = useState(null), [entry, setEntry] = useState(null), [carry, setCarry] = useState(null);
    const act = (a, from) => {
      const v = a === 'track' ? {} : a === 'details' ? { section: 'details' } : a === 'survey' ? { section: 'survey' } : a.startsWith('doc:') ? { section: 'docs', doc: a.slice(4) } : {};
      setView({ ...v, from, k: Date.now() }); setScreen('track');
    };
    const tab = (k) => { if (k === 'home' || k === 'claims') setScreen(k); };
    const preview = (m) => {
      if (m === 'video') { window.CIC_Hist.preview('fresh'); startVoice(false, 'video'); return; }   // video survey flow: the call starts with the video
      window.CIC_Hist.preview(m); setScreen('claims'); setView(v => ({ ...v, k: Date.now() }));
    };
    const startVoice = (again, ent) => {
      const c = again === true ? window.CIC_Hist.claim() : null;
      setReturning(c ? { claim_id: c.claim_id, incident: c.incident, vehicle: c.vehicle, settlement: c.settlement, next: c.next } : null);
      setResume(null); setCarry(null); setEntry(ent === 'video' ? 'video' : null); setRun(r => r + 1); setScreen('session');
    };
    // A claim saved as a draft (licence and RC not uploaded yet): upload them, check the review, file it. No call needed.
    const finishDraft = () => { const d = window.CIC_Hist.draft(); if (!d) return; setReturning(null);
      const c = d.claim, videoOnly = c.video_later && c.video !== 'done' && c.docs.rc && c.docs.dl_owner;
      if (videoOnly) { setResume(null); setCarry(d); setEntry('resume'); setRun(r => r + 1); setScreen('session'); return; }   // the video is left: a call with Asha
      setCarry(null); setEntry(null); setResume(d); setRun(r => r + 1); setScreen('session'); };
    return h('div', { style: { width: '100%', height: '100%', overflow: 'hidden', position: 'relative', fontFamily: 'var(--font-sans)', color: 'var(--textPrimary)', background: 'var(--surfacePagePrimary)' } },
      screen === 'name' && h(NameScreen, { key: 'name', initial: name, onSave: saveName, onBack: name ? () => setScreen('home') : null }),
      screen === 'home' && h(Home, { key: 'home', onPreview: preview, onTab: tab, name, onEditName: () => setScreen('name') }),
      screen === 'claims' && h(Claims, { key: 'claims', onPreview: preview, onTab: tab, onStartVoice: () => startVoice(false), onHistory: () => setScreen('history'), onTrack: () => act('track', 'claims'), onFinishDraft: finishDraft, name }),
      screen === 'history' && h(History, { key: 'hist', onBack: () => setScreen('claims'), onTalk: () => startVoice(true), onAction: (a) => act(a, 'history') }),
      screen === 'track' && h(Track, { key: 'track' + view.k, section: view.section, doc: view.doc, onBack: () => setScreen(view.from), onTalk: () => startVoice(true) }),
      screen === 'session' && h(Session, { key: run, language: 'auto', name, returning, resume, entry, carry, onExit: (why) => { if (why === 'retry') startVoice(false); else if (why === 'again') startVoice(true); else if (why === 'track') act('track', 'claims'); else setScreen(why === 'home' ? 'home' : why === 'history' ? 'history' : 'claims'); } }));
  }

  ReactDOM.createRoot(document.getElementById('root')).render(h(App));
})();
