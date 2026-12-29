import { T, usePrefs } from '../../context/PrefsContext.jsx';

export const CHARACTER_LABEL = { standard: T('Standard figure'), long: T('Long-limbed figure'), short: T('Short figure, large head') };

/** Choose the cartoon's body. Remembered as a preference; it never affects how a movement is measured or compared. */
export default function CharacterPicker({ value, onChange, compact = false, name = 'character' }) {
  const { t } = usePrefs();
  return (
    <fieldset>
      <legend className={compact ? 'sr-only' : 'label'}>{t('Character')}</legend>
      <div className="grid grid-cols-3 gap-2">
        {Object.entries(CHARACTER_LABEL).map(([id, label]) => (
          <label key={id} className={`group relative flex cursor-pointer flex-col items-center gap-1 rounded-md border px-1 pb-2 pt-1 text-center text-sm font-semibold leading-tight has-[:focus-visible]:outline has-[:focus-visible]:outline-[3px] has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-adjust-400 ${value === id ? 'border-teal-300 bg-teal-800 text-white' : 'border-navy-600 bg-navy-800 text-navy-100 hover:border-navy-400'}`}>
            <input type="radio" name={name} value={id} checked={value === id} onChange={() => onChange(id)} className="sr-only" />
            <img src={`/art/${id}.webp`} alt="" width="240" height="280" className={`w-full object-contain object-bottom ${compact ? 'h-14' : 'h-20'}`} />
            {t(label)}
          </label>
        ))}
      </div>
    </fieldset>
  );
}
