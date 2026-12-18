import { useEffect, useRef } from "react";
import flatpickr from "flatpickr";

interface DateFieldProps {
  id: string;
  /** dd/mm/yyyy, or "" for no date */
  value: string;
  onChange: (value: string) => void;
  /** what a screen reader announces (the visible label is the placeholder) */
  label: string;
  placeholder?: string;
}

// A dd/mm/yyyy field: the calendar opens on focus and a date can be typed. (<input type="date"> shows mm/dd/yyyy on an English browser.)
export default function DateField({ id, value, onChange, label, placeholder = "dd/mm/yyyy" }: DateFieldProps) {
  const inputRef = useRef<HTMLInputElement>(null);
  const fpRef = useRef<flatpickr.Instance | null>(null);
  const onChangeRef = useRef(onChange);
  onChangeRef.current = onChange;

  useEffect(() => {
    if (!inputRef.current) return;
    const fp = flatpickr(inputRef.current, {
      dateFormat: "d/m/Y",
      allowInput: true,
      disableMobile: true, // on a phone flatpickr would add a native date input beside this one (React puts type="text" back, so both show)
      monthSelectorType: "static",
      onChange: (_dates, str) => onChangeRef.current(str),
    });
    fpRef.current = Array.isArray(fp) ? fp[0] : fp;
    return () => { fpRef.current?.destroy(); fpRef.current = null; };
  }, []);

  // the parent clears / sets the date: follow it without firing onChange again
  useEffect(() => {
    if (fpRef.current && inputRef.current && inputRef.current.value !== value) fpRef.current.setDate(value || [], false, "d/m/Y");
  }, [value]);

  return (
    <input
      ref={inputRef}
      id={id}
      type="text"
      inputMode="numeric"
      autoComplete="off"
      aria-label={label}
      placeholder={placeholder}
      defaultValue={value}
      className="h-11 w-full rounded-lg border border-gray-300 bg-transparent px-4 py-2.5 text-sm text-gray-800 shadow-theme-xs placeholder:text-gray-400 focus:border-brand-300 focus:outline-hidden focus:ring-3 focus:ring-brand-500/20 dark:border-gray-700 dark:bg-gray-900 dark:text-white/90 dark:placeholder:text-white/30 dark:focus:border-brand-800"
    />
  );
}
