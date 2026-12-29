import { useEffect, useRef, useState } from 'react';
import CharacterPicker from '../components/motion/CharacterPicker.jsx';
import Icon from '../components/Icon.jsx';
import { Alert, PageTitle, useTitle } from '../components/ui.jsx';
import { usePrefs } from '../context/PrefsContext.jsx';
import { listCameras } from '../pose-tracking/cameraManager.js';
import { Voice, recognitionAvailable } from '../voice-assistant/voice.js';

function Toggle({ id, label, help, checked, onChange }) {
  return (
    <div className="-mx-2 flex items-start gap-3 rounded-md px-2 py-2.5 hover:bg-teal-50">
      <input id={id} type="checkbox" className="mt-1 h-6 w-6 flex-none" checked={checked} onChange={(e) => onChange(e.target.checked)} />
      <label htmlFor={id}><span className="font-bold">{label}</span>{help && <span className="help block">{help}</span>}</label>
    </div>
  );
}

export default function Settings() {
  const { t, prefs, update, lang } = usePrefs();
  useTitle(t('Settings'));
  const voice = useRef(null);
  const [cams, setCams] = useState([]);
  const [searched, setSearched] = useState(false);
  const [hasVoice, setHasVoice] = useState(true);
  useEffect(() => {
    voice.current = new Voice();
    const id = setTimeout(() => setHasVoice(voice.current.hasVoice(lang)), 600);
    return () => { clearTimeout(id); voice.current.cancel(); };
  }, [lang]);

  const testVoice = () => {
    voice.current.enabled = true;
    voice.current.speak(lang === 'ur' ? 'یہ آواز کی جانچ ہے۔' : 'This is a test of the spoken guidance.', lang);
  };

  return (
    <div className="mx-auto max-w-2xl space-y-5">
      <PageTitle>{t('Settings')}</PageTitle>

      <section className="panel panel-body space-y-3">
        <h2 className="h-section">{t('Language')}</h2>
        <div className="grid grid-cols-2 gap-3">
          {[['en', 'English'], ['ur', 'اردو (Urdu)']].map(([v, label]) => (
            <label key={v} lang={v} className={`choice ${prefs.language === v ? 'choice-on' : ''}`}>
              <input type="radio" name="lang" checked={prefs.language === v} onChange={() => update({ language: v })} /> {label}
            </label>
          ))}
        </div>
        {lang === 'ur' && <p className="help">{t('The Urdu wording has not yet been checked by a native speaker or a physiotherapist. Please ask your physiotherapist if anything is unclear.')}</p>}
      </section>

      <section className="panel panel-body divide-y divide-line">
        <h2 className="pb-2 h-section">{t('Easier to see and use')}</h2>
        <div className="py-3">
          <label htmlFor="scale" className="font-bold">{t('Text size')}: <bdi>{Math.round(prefs.text_scale * 100)}%</bdi></label>
          <input id="scale" type="range" min="0.9" max="1.6" step="0.1" value={prefs.text_scale} onChange={(e) => update({ text_scale: Number(e.target.value) })} className="mt-2 w-full" />
        </div>
        <Toggle id="hc" label={t('High contrast')} checked={prefs.high_contrast} onChange={(v) => update({ high_contrast: v })} />
        <Toggle id="rm" label={t('Reduce motion')} help={t('Stops pulsing and smooth camera moves. The exercise demonstration itself still moves, because that is the lesson.')} checked={prefs.reduce_motion} onChange={(v) => update({ reduce_motion: v })} />
        <Toggle id="cap" label={t('Show captions')} help={t('Always show the coach’s messages as text.')} checked={prefs.captions} onChange={(v) => update({ captions: v })} />
      </section>

      <section className="stage rounded-lg p-4 sm:p-5"><CharacterPicker value={prefs.character} onChange={(character) => update({ character })} /></section>

      <section className="panel panel-body divide-y divide-line">
        <h2 className="pb-2 h-section">{t('Voice')}</h2>
        <Toggle id="vg" label={t('Spoken guidance')} help={t('The coach reads its messages aloud using a voice built into your device. Nothing is sent anywhere.')} checked={prefs.voice_guidance} onChange={(v) => update({ voice_guidance: v })} />
        {prefs.voice_guidance && (
          <div className="py-3">
            <button type="button" className="btn btn-secondary" onClick={testVoice}><Icon name="sound" />{t('Test the voice')}</button>
            {!hasVoice && <Alert kind="warn" className="mt-3">{t('No voice for this language is installed on this device, so messages are shown as text only.')}</Alert>}
          </div>
        )}
        {recognitionAvailable() ? (
          <>
            <Toggle id="vc" label={t('Voice commands (optional)')} checked={prefs.voice_commands} onChange={(v) => update({ voice_commands: v })}
              help={t('Say “pause”, “repeat”, “pain” or “stop session”. In Chrome and Edge, the browser sends what the microphone hears to the browser maker’s speech service to turn it into text. It is off unless you turn it on. The buttons always work.')} />
          </>
        ) : <p className="py-3 help">{t('Voice commands are not available in this browser. The buttons always work.')}</p>}
      </section>

      <section className="panel panel-body space-y-3">
        <h2 className="h-section">{t('Camera')}</h2>
        <div>
          <label className="label" htmlFor="mirror">{t('Camera picture')}</label>
          <select id="mirror" className="input" value={prefs.camera_view} onChange={(e) => update({ camera_view: e.target.value })}>
            <option value="mirror">{t('Mirror (like a mirror)')}</option><option value="normal">{t('Normal')}</option>
          </select>
        </div>
        <div>
          <label className="label" htmlFor="q">{t('Tracking quality')}</label>
          <select id="q" className="input" value={prefs.model_quality} onChange={(e) => update({ model_quality: e.target.value })}>
            <option value="lite">{t('Standard (faster, works on most devices)')}</option><option value="full">{t('High (more accurate, needs a faster device)')}</option>
          </select>
        </div>
        <div>
          <button type="button" className="btn btn-secondary" onClick={async () => { setCams(await listCameras().catch(() => [])); setSearched(true); }}>{t('Find cameras')}</button>
          {searched && cams.length === 0 && <p className="help mt-2" role="status">{t('No camera was found. Connect one and try again.')}</p>}
          {cams.length > 0 && (
            <div className="mt-3">
              <label className="label" htmlFor="dev">{t('Preferred camera')}</label>
              <select id="dev" className="input" value={prefs.camera_device_id} onChange={(e) => update({ camera_device_id: e.target.value })}>
                <option value="">{t('Default')}</option>
                {cams.map((c) => <option key={c.id} value={c.id}>{c.label}</option>)}
              </select>
              <p className="help">{t('Camera names appear after you have allowed camera access once, for example by starting a session.')}</p>
            </div>
          )}
        </div>
      </section>
    </div>
  );
}
