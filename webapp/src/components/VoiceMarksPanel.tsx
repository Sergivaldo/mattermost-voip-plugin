import React, {useLayoutEffect, useRef, useState} from 'react';
import {DeleteIcon, EditIcon, PlusIcon} from './IconButtons';
import {updateMarks} from '../marks/marksStore';
import {limitMarkName, markNameLength, maxMarkNameLength, maxMarks, VoiceMark} from '../marks/VoiceMark';
import {formatTime} from '../utils/DateTimeUtils';

interface MarkFormProps {
  mark: VoiceMark;
  saving: boolean;
  onSave: (name: string) => void;
  onCancel: () => void;
}

function MarkForm({mark, saving, onSave, onCancel}: MarkFormProps): JSX.Element {
  const [name, setName] = useState(mark.name);
  const input = useRef<HTMLInputElement>(null);
  // Mattermost sends what is typed to the message box whenever nothing has the focus, so it cannot wait for an effect.
  useLayoutEffect(() => { input.current?.focus(); }, []);

  return <form onSubmit={(event) => { event.preventDefault(); if (name.trim()) onSave(name.trim()); }}
    onKeyDown={(event) => { if (event.key === 'Escape') { event.preventDefault(); onCancel(); } }}>
    <label>
      <time>{formatTime(mark.seconds)}</time>
      <input ref={input} type="text" value={name} aria-label="Nome da marcação" placeholder="Nome da marcação" onChange={(event) => setName(limitMarkName(event.target.value))} />
      <small>{markNameLength(name)}/{maxMarkNameLength}</small>
    </label>
    <div>
      <button type="button" onClick={onCancel}>Cancelar</button>
      <button type="submit" disabled={saving || !name.trim()}>Salvar</button>
    </div>
  </form>;
}

interface Props {
  postId: string;
  marks: VoiceMark[];
  currentSeconds: number;
  onPause: () => void;
  onPlayFrom: (seconds: number) => void;
}

export default function VoiceMarksPanel({postId, marks, currentSeconds, onPause, onPlayFrom}: Props): JSX.Element {
  const [editing, setEditing] = useState<VoiceMark | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState(false);
  const panel = useRef<HTMLDivElement>(null);

  // Keeps the focus in the panel when the focused control goes away.
  useLayoutEffect(() => {
    if (!editing) panel.current?.focus();
  }, [editing, marks]);

  async function save(next: VoiceMark[]): Promise<void> {
    setSaving(true);
    setError(false);
    try {
      await updateMarks(postId, next);
      setEditing(null);
    } catch {
      setError(true);
    } finally {
      setSaving(false);
    }
  }

  function withoutMark(mark: VoiceMark): VoiceMark[] {
    return marks.filter(({seconds}) => seconds !== mark.seconds);
  }

  function startMarking(): void {
    onPause();
    setError(false);
    setEditing({seconds: currentSeconds, name: ''});
  }

  function edit(mark: VoiceMark): void {
    setError(false);
    setEditing(mark);
  }

  const form = editing && <MarkForm key={editing.seconds} mark={editing} saving={saving}
    onSave={(name) => void save([...withoutMark(editing), {seconds: editing.seconds, name}])} onCancel={() => { setError(false); setEditing(null); }} />;
  const isNew = editing !== null && !marks.some(({seconds}) => seconds === editing.seconds);
  const isFull = marks.length >= maxMarks;
  const isMarked = marks.some(({seconds}) => seconds === currentSeconds);

  let hint = '';
  if (isFull) hint = `Limite de ${maxMarks} marcações. Apague uma para marcar outra.`;
  else if (currentSeconds === 0) hint = 'Pause no trecho que quer marcar';
  else if (isMarked) hint = 'Este trecho já está marcado';

  return <div ref={panel} tabIndex={-1}>
    <header><span>Marcações</span><span>{marks.length} de {maxMarks}</span></header>
    {marks.length > 0 && <ul>
      {marks.map((mark) => <li key={mark.seconds}>
        {editing?.seconds === mark.seconds ? form : <>
          <button type="button" title={`Ouvir a partir de ${formatTime(mark.seconds)}`} onClick={() => onPlayFrom(mark.seconds)}>
            <time>{formatTime(mark.seconds)}</time><span>{mark.name}</span>
          </button>
          <button type="button" aria-label={`Renomear ${mark.name}`} title="Renomear" disabled={saving} onClick={() => edit(mark)}><EditIcon /></button>
          <button type="button" aria-label={`Apagar ${mark.name}`} title="Apagar" disabled={saving} onClick={() => void save(withoutMark(mark))}><DeleteIcon /></button>
        </>}
      </li>)}
    </ul>}
    <footer>
      {isNew ? form : <>
        <button type="button" disabled={hint !== '' || editing !== null} onClick={startMarking}>
          <PlusIcon />Marcar trecho{currentSeconds > 0 && ` ${formatTime(currentSeconds)}`}
        </button>
        {hint && <p>{hint}</p>}
      </>}
      {error && <p role="alert">Não foi possível salvar. Tente novamente.</p>}
    </footer>
  </div>;
}
