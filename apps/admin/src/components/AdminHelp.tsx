'use client';

import React, { cloneElement, useEffect, useId, useRef, useState, type ReactElement } from 'react';
import { createPortal } from 'react-dom';

type HelpProps = { title: string; text: string };

export function HelpTip({ title, text }: HelpProps) {
  const [open, setOpen] = useState(false);
  const id = useId();
  const trigger = useRef<HTMLButtonElement>(null);
  const dialog = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    if (!open) return;
    const panel = dialog.current!;
    const opener = trigger.current;
    panel.showModal();
    return () => {
      panel.close();
      if (opener?.isConnected) opener.focus({ preventScroll: true });
    };
  }, [open]);

  return <>
    <button ref={trigger} type="button" className="help-trigger" aria-label={`شرح ${title}`}
      aria-haspopup="dialog" aria-expanded={open} aria-controls={open ? id : undefined}
      onClick={event => { event.stopPropagation(); setOpen(true); }}>
      <span aria-hidden="true">؟</span>
    </button>
    {open && createPortal(
      <dialog ref={dialog} id={id} className="help-dialog" dir="rtl" lang="ar"
        aria-labelledby={id + '-title'} aria-describedby={id + '-description'}
        onCancel={event => { event.preventDefault(); setOpen(false); }}
        onKeyDown={event => {
          // Let the native dialog handle Tab and Escape without activating the editor underneath.
          if (event.key === 'Tab' || event.key === 'Escape') event.stopPropagation();
        }}
        onClick={event => {
          event.stopPropagation();
          if (event.target === event.currentTarget) setOpen(false);
        }}>
        <div className="help-content">
          <div className="help-title-row">
            <span className="help-emblem" aria-hidden="true">؟</span>
            <h2 id={id + '-title'}>{title}</h2>
          </div>
          <p id={id + '-description'}>{text}</p>
          <button type="button" className="help-dismiss" onClick={() => setOpen(false)}>فهمت</button>
        </div>
      </dialog>, document.body)}
  </>;
}

type FieldProps = { label: string; help: string; className?: string; htmlFor?: string; children?: ReactElement<{ id?: string }> };

export function HelpField({ label, help, className, htmlFor, children }: FieldProps) {
  const generatedId = useId();
  const id = htmlFor ?? children?.props.id ?? generatedId;
  return <div className={className}>
    <span className="help-caption"><label htmlFor={id}>{label}</label><HelpTip title={label.replace(/\s*\*$/, '')} text={help} /></span>
    {children && cloneElement(children, { id })}
  </div>;
}
