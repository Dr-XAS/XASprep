import { useRef } from 'react';
import { MonitorIcon, MoonIcon, SunIcon } from './icons';
import './ThemeSelector.css';

const CHOICES = [
  { value: 'system', label: 'System', icon: <MonitorIcon size={15} aria-hidden="true" />, title: 'Follow the system theme' },
  { value: 'light', label: 'Light', icon: <SunIcon size={15} aria-hidden="true" />, title: 'Light theme' },
  { value: 'dark', label: 'Dark', icon: <MoonIcon size={15} aria-hidden="true" />, title: 'Dark theme' },
];

/** System, light and dark, the same three choices the other Dr.XAS apps offer. */
export default function ThemeSelector({ value, onChange }) {
  const buttons = useRef([]);

  // A radio group is one tab stop; the arrow keys move the choice within it.
  function onKeyDown(event, index) {
    const step = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[event.key];
    if (!step) return;
    event.preventDefault();
    const next = (index + step + CHOICES.length) % CHOICES.length;
    onChange(CHOICES[next].value);
    buttons.current[next]?.focus();
  }

  return (
    <div className="theme-selector" role="radiogroup" aria-label="Color theme">
      {CHOICES.map(({ value: choice, label, icon, title }, index) => (
        <button key={choice} ref={element => { buttons.current[index] = element; }} type="button" role="radio"
          className="theme-choice" aria-checked={value === choice} aria-label={`${label} theme`} title={title}
          tabIndex={value === choice ? 0 : -1} onClick={() => onChange(choice)} onKeyDown={event => onKeyDown(event, index)}>
          {icon}
        </button>
      ))}
    </div>
  );
}
